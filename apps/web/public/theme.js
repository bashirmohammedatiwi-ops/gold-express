// يعمل قبل رسم الصفحة، فلا تومض بالأبيض لمن اختار الوضع الليلي
try {
  document.documentElement.dataset.theme = localStorage.getItem("theme") ?? "light";
} catch {
  // التخزين ممنوع في هذا المتصفح، فيبقى الوضع النهاري
}
