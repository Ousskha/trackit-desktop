import { db, type Loan, type LoanRepayment, type PaymentMethod } from "@/lib/db";
import { logActivity } from "@/lib/activity";

/**
 * Next sequential loan / repayment reference. Must run inside a transaction
 * that already covers the settings table.
 */
async function nextLoanRef(kind: "loan" | "loanRepayment"): Promise<string> {
  const field = kind === "loan" ? "loanSeq" : "loanPaySeq";
  const prefix = kind === "loan" ? "L" : "LR";
  const rows = await db.settings.toArray();
  const settings = rows[0];
  let next = 1;
  if (settings?.id) {
    next = ((settings as any)[field] || 0) + 1;
    await db.settings.update(settings.id, { [field]: next } as any);
  }
  return `${prefix}-${String(next).padStart(6, "0")}`;
}

/** Outstanding balance of a loan. */
export function loanRemaining(loan: { amount: number; paid?: number }): number {
  return Math.max(0, loan.amount - (loan.paid || 0));
}

export interface LoanTotals {
  borrowed: number;
  repaid: number;
  outstanding: number;
  count: number;
  active: number;
  settled: number;
}

/** Aggregate figures for a set of loans. */
export function loanTotals(loans: Loan[]): LoanTotals {
  const borrowed = loans.reduce((a, l) => a + l.amount, 0);
  const repaid = loans.reduce((a, l) => a + (l.paid || 0), 0);
  const settled = loans.filter((l) => loanRemaining(l) <= 0.001).length;
  return {
    borrowed,
    repaid,
    outstanding: Math.max(0, borrowed - repaid),
    count: loans.length,
    active: loans.length - settled,
    settled,
  };
}

export interface LoanInput {
  lender: string;
  amount: number;
  date: number;
  dueDate?: number;
  note?: string;
  paymentMethod?: PaymentMethod;
}

/**
 * Records a loan received. It is a liability: it never touches sales,
 * expenses or profit — only the loan ledger.
 */
export async function createLoan(input: LoanInput): Promise<number> {
  const id = await db.transaction("rw", db.loans, db.settings, async () => {
    const reference = await nextLoanRef("loan");
    return db.loans.add({
      ...input,
      paid: 0,
      remaining: input.amount,
      reference,
    });
  });
  await logActivity("loan_create", `${input.lender} — ${input.amount}`);
  return id;
}

export async function updateLoan(id: number, input: LoanInput): Promise<void> {
  const loan = await db.loans.get(id);
  if (!loan) return;
  const paid = loan.paid || 0;
  await db.loans.update(id, {
    ...input,
    paid,
    remaining: Math.max(0, input.amount - paid),
  });
  await logActivity("loan_edit", `${input.lender} — ${input.amount}`);
}

/** Removes a loan together with its repayment history. */
export async function deleteLoan(id: number): Promise<void> {
  const loan = await db.loans.get(id);
  await db.transaction("rw", db.loans, db.loanRepayments, async () => {
    await db.loanRepayments.where("loanId").equals(id).delete();
    await db.loans.delete(id);
  });
  await logActivity("loan_delete", loan ? `${loan.lender} — ${loan.amount}` : String(id));
}

export interface RepaymentInput {
  amount: number;
  date: number;
  note?: string;
  paymentMethod?: PaymentMethod;
}

/**
 * Records a repayment against a loan. Repayments settle principal only, so
 * they are never written to the expenses table and never reduce profit.
 */
export async function repayLoan(
  loanId: number,
  input: RepaymentInput,
): Promise<{ id: number; reference: string }> {
  const result = await db.transaction("rw", db.loans, db.loanRepayments, db.settings, async () => {
    const loan = await db.loans.get(loanId);
    if (!loan) throw new Error("Loan not found");
    const outstanding = loanRemaining(loan);
    if (!input.amount || input.amount <= 0) throw new Error("Invalid amount");
    if (input.amount > outstanding + 0.001) throw new Error("Amount exceeds the remaining balance");

    const reference = await nextLoanRef("loanRepayment");
    const paid = (loan.paid || 0) + input.amount;
    await db.loans.update(loanId, { paid, remaining: Math.max(0, loan.amount - paid) });
    const id = await db.loanRepayments.add({ loanId, ...input, reference });
    return { id, reference, lender: loan.lender };
  });
  await logActivity("loan_repayment", `${result.reference} — ${result.lender} — ${input.amount}`);
  return { id: result.id, reference: result.reference };
}

/** Deletes a repayment and restores the loan's balance. */
export async function deleteRepayment(repayment: LoanRepayment): Promise<void> {
  await db.transaction("rw", db.loans, db.loanRepayments, async () => {
    await db.loanRepayments.delete(repayment.id!);
    const loan = await db.loans.get(repayment.loanId);
    if (!loan) return;
    const paid = Math.max(0, (loan.paid || 0) - repayment.amount);
    await db.loans.update(loan.id!, { paid, remaining: Math.max(0, loan.amount - paid) });
  });
}