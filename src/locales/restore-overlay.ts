import type { Ns } from "@/lib/i18n-ns";


const dict: Ns = {
  ar: {
    title: "استرجاع النسخة الاحتياطية",
    validating: "جارٍ التحقق من صحة الملف...",
    restoring: "جارٍ استرجاع البيانات...",
    migrating: "جارٍ تحديث بيانات الاعتماد...",
    finalizing: "جارٍ إنهاء الاسترجاع...",
    success: "تم الاسترجاع بنجاح! جارٍ إعادة التحميل...",
    failed: "فشل الاسترجاع",
    retry: "حاول مرة أخرى",
  },
  fr: {
    title: "Restauration de la sauvegarde",
    validating: "Validation du fichier...",
    restoring: "Restauration des données...",
    migrating: "Mise à jour des identifiants...",
    finalizing: "Finalisation de la restauration...",
    success: "Restauration réussie ! Rechargement...",
    failed: "Échec de la restauration",
    retry: "Réessayer",
  },
  en: {
    title: "Restoring Backup",
    validating: "Validating file...",
    restoring: "Restoring data...",
    migrating: "Updating credentials...",
    finalizing: "Finalizing restore...",
    success: "Restore successful! Reloading...",
    failed: "Restore failed",
    retry: "Try again",
  },
};

export default dict;
