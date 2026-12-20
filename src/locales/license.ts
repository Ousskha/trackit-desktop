import type { Ns } from "@/lib/i18n-ns";

const dict: Ns = {
  ar: {
    s_not_activated: "غير مفعّل", issued: "تاريخ الإصدار", lastOnline: "آخر تحقق عبر الإنترنت", requestCode: "رمز طلب التفعيل (أرسله للمالك)", requestHint: "أرسل هذا الرمز للمالك ليصدر لك ترخيصًا مرتبطًا بهذا الجهاز.", lowEntropy: "تنبيه: هوية العتاد ضعيفة على هذا الجهاز (ربما جهاز افتراضي).", nativeError: "تعذّر الوصول إلى محرك الترخيص. أعد تشغيل البرنامج.",
    title: "تفعيل Trackit", sub: "هذا الجهاز غير مفعّل. أرسل رمز الجهاز لمالك البرنامج ليمنحك ملف الترخيص ثم استورده هنا.",
    deviceCode: "رمز هذا الجهاز", copy: "نسخ", copied: "تم النسخ", importFile: "استيراد ملف الترخيص", paste: "أو الصق نص الترخيص هنا", activate: "تفعيل",
    ok: "تم التفعيل بنجاح", loading: "جارٍ التحقق…", notConfigured: "هذه النسخة غير مهيّأة بمفتاح الترخيص العام. تواصل مع المالك.",
    s_valid: "الترخيص ساري", s_expiring: "الترخيص على وشك الانتهاء", s_expired: "انتهى الترخيص", s_bad_signature: "ملف الترخيص غير صالح أو تم التلاعب به",
    s_malformed: "ملف ترخيص غير صالح", s_wrong_device: "هذا الترخيص غير مخصص لهذا الجهاز", s_revoked: "تم إلغاء هذا الترخيص",
    s_suspended: "الترخيص موقوف مؤقتًا", s_clock_rollback: "تم اكتشاف تغيير في ساعة الجهاز. صحّح التاريخ ثم أعد المحاولة", s_online_required: "يلزم الاتصال بالإنترنت للتحقق من الترخيص",
    section: "الترخيص", customer: "الزبون", licenseId: "رقم الترخيص", expires: "ينتهي", permanent: "دائم", daysLeft: "يوم متبقٍّ", modules: "الوحدات المفعّلة",
    verify: "تحقق الآن", replace: "استبدال الترخيص", banner: "ينتهي الترخيص خلال {n} يوم — تواصل مع المالك للتجديد.",
    locked: "هذه الميزة غير مشمولة في ترخيصك.", checkOk: "تم التحقق", checkOffline: "لا يوجد اتصال", checkNone: "لا يوجد رابط تحقق",
  },
  fr: {
    s_not_activated: "Non activé", issued: "Émise le", lastOnline: "Dernière vérification en ligne", requestCode: "Code de demande d'activation (à envoyer au propriétaire)", requestHint: "Envoyez ce code au propriétaire pour obtenir une licence liée à cet appareil.", lowEntropy: "Attention : identité matérielle faible sur cet appareil (machine virtuelle ?).", nativeError: "Moteur de licence inaccessible. Redémarrez le logiciel.",
    title: "Activation de Trackit", sub: "Cet appareil n'est pas activé. Envoyez le code appareil au propriétaire du logiciel, puis importez ici le fichier de licence reçu.",
    deviceCode: "Code de cet appareil", copy: "Copier", copied: "Copié", importFile: "Importer le fichier de licence", paste: "ou collez le texte de la licence ici", activate: "Activer",
    ok: "Activation réussie", loading: "Vérification…", notConfigured: "Cette version n'a pas de clé publique de licence. Contactez le propriétaire.",
    s_valid: "Licence valide", s_expiring: "Licence bientôt expirée", s_expired: "Licence expirée", s_bad_signature: "Fichier de licence invalide ou modifié",
    s_malformed: "Fichier de licence invalide", s_wrong_device: "Cette licence n'est pas destinée à cet appareil", s_revoked: "Cette licence a été révoquée",
    s_suspended: "Licence suspendue", s_clock_rollback: "Horloge de l'appareil modifiée. Corrigez la date puis réessayez", s_online_required: "Une connexion internet est requise pour vérifier la licence",
    section: "Licence", customer: "Client", licenseId: "N° de licence", expires: "Expire", permanent: "Permanente", daysLeft: "jours restants", modules: "Modules activés",
    verify: "Vérifier maintenant", replace: "Remplacer la licence", banner: "La licence expire dans {n} jour(s) — contactez le propriétaire pour la renouveler.",
    locked: "Cette fonctionnalité n'est pas incluse dans votre licence.", checkOk: "Vérifié", checkOffline: "Hors ligne", checkNone: "Pas d'URL de vérification",
  },
  en: {
    s_not_activated: "Not activated", issued: "Issued", lastOnline: "Last online check", requestCode: "Activation request code (send to the owner)", requestHint: "Send this code to the owner to get a license bound to this device.", lowEntropy: "Warning: weak hardware identity on this device (virtual machine?).", nativeError: "License engine unreachable. Restart the app.",
    title: "Activate Trackit", sub: "This device is not activated. Send the device code to the software owner, then import the license file you receive.",
    deviceCode: "This device's code", copy: "Copy", copied: "Copied", importFile: "Import license file", paste: "or paste the license text here", activate: "Activate",
    ok: "Activated successfully", loading: "Checking…", notConfigured: "This build has no license public key. Contact the owner.",
    s_valid: "License valid", s_expiring: "License expiring soon", s_expired: "License expired", s_bad_signature: "License file is invalid or has been modified",
    s_malformed: "Invalid license file", s_wrong_device: "This license is not issued for this device", s_revoked: "This license has been revoked",
    s_suspended: "License suspended", s_clock_rollback: "Device clock change detected. Fix the date and try again", s_online_required: "Internet connection required to verify the license",
    section: "License", customer: "Customer", licenseId: "License ID", expires: "Expires", permanent: "Permanent", daysLeft: "days left", modules: "Enabled modules",
    verify: "Verify now", replace: "Replace license", banner: "License expires in {n} day(s) — contact the owner to renew.",
    locked: "This feature is not included in your license.", checkOk: "Verified", checkOffline: "Offline", checkNone: "No verification URL",
  },
};

export default dict;
