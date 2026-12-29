import { Panel, PanelTitle } from "@/components/ui";
import { DownloadButton } from "@/features/downloads/download-button";

/** ما يعمل به الفرع إذا توقف النظام أو الإنترنت */
export const PaperList = ({ branchId }: { branchId: number }) => (
  <Panel>
    <PanelTitle>قائمة الورق</PanelTitle>
    <div className="grid justify-items-start gap-3 px-5 pb-5">
      <p>
        كل شحنة مفتوحة ومكانها ومبلغها، ومندوب مندوب. اطبعها كل مساء: إذا توقف النظام تعملون بها
        وتكتبون النتيجة بجانب كل شحنة، ثم تُدخل حين يعود.
      </p>
      <DownloadButton name="paper-list" filters={{ branchId }} hasPhones label="نزّل قائمة الورق" />
    </div>
  </Panel>
);
