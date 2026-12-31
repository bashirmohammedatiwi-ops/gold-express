/** مكان نافذة ينزل برنامجها الآن: ظلها وكلمة، فلا يضغط زرها مرتين على شبكة بطيئة */
export const Opening = () => (
  <p
    role="status"
    className="fixed inset-0 z-40 grid place-items-center bg-side/60 font-bold text-white"
  >
    جارٍ الفتح…
  </p>
);
