// يعمل قبل رسم الصفحة، فلا تومض بالأبيض لمن اختار الوضع الليلي
try {
  // صفحة الزبون بلا زر للوضع، فتتبع هاتفه
  const isNight =
    location.pathname.startsWith("/t/") && matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme =
    localStorage.getItem("theme") ?? (isNight ? "dark" : "light");
} catch {
  // التخزين ممنوع في هذا المتصفح، فيبقى الوضع النهاري
}
