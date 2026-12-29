import type { CourierDay } from "@dahab/shared";
import { CourierDayWork } from "./courier-day-work";
import { HeldPanel } from "./held-panel";
import { CourierTeamPanel } from "./main-courier";
import { NewPhones } from "./new-phones";
import { UnplacedResults } from "./unplaced-results";

/** يوم مندوب واحد: ما ينقص إقفاله وتأكيده، وبجانبه ما معه */
export const CourierDayView = ({
  day,
  back,
  onClosed,
}: {
  day: CourierDay;
  /** الشاشة التي فُتح منها، ويُرجع إليها بعد المسح */
  back: string;
  onClosed?: () => void;
}) => (
  <>
    <NewPhones courierId={day.courierId} />
    <UnplacedResults day={day} />
    {/* عرض المكان يقرر: صفحة كاملة، أو بجانب قائمة الإقفال */}
    <div className="@container">
      <div className="grid items-start gap-4.5 @min-[64em]:grid-cols-[1.4fr_1fr]">
        <div className="flex min-w-0 flex-col gap-4.5 empty:hidden @min-[64em]:order-last">
          <CourierDayWork day={day} back={back} onClosed={onClosed} />
          <CourierTeamPanel day={day} />
        </div>
        <HeldPanel day={day} />
      </div>
    </div>
  </>
);
