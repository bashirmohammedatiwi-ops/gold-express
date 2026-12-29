import { DownloadButton, type DownloadProps } from "@/features/downloads/download-button";
import { ShipmentSearch } from "@/features/shipments/shipment-search";
import { type FrameProps, PageFrame } from "./page-frame";
import { PageTools } from "./page-tools";
import { SectionTabs } from "./section-tabs";

/** شاشة كاملة: الرأس الأزرق وفيه اسمها وأفعالها والتنزيل والبحث، ثم محتواها */
export const Page = ({
  download,
  search = true,
  header,
  ...frame
}: FrameProps & {
  /** كل شاشة فيها بيانات تُنزَّل. شاشات الإدخال والمسح بلا ملف */
  download?: DownloadProps;
  search?: boolean;
}) => (
  <PageFrame
    {...frame}
    tools={<PageTools />}
    end={
      <>
        {download && (
          // زر باسم طويل ينزل على الهاتف تحت اسم الشاشة
          <div className={download.label ? "max-sm:order-last max-sm:w-full" : ""}>
            <DownloadButton {...download} />
          </div>
        )}
        {search && <ShipmentSearch />}
      </>
    }
    header={
      <>
        <SectionTabs />
        {header}
      </>
    }
  />
);
