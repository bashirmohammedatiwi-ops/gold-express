// يعمل قبل رسم الصفحة، فلا تومض بالأبيض لمن اختار الوضع الليلي، ولا تتحرك القائمة لمن طواها
try {
  const page = document.documentElement.dataset;
  // صفحة الزبون بلا زر للوضع، فتتبع هاتفه
  const isNight =
    location.pathname.startsWith("/t/") && matchMedia("(prefers-color-scheme: dark)").matches;
  page.theme = localStorage.getItem("theme") ?? (isNight ? "dark" : "light");
  page.menu = localStorage.getItem("menu") ?? "open";
} catch {
  // التخزين ممنوع في هذا المتصفح، فيبقى الوضع النهاري
}
