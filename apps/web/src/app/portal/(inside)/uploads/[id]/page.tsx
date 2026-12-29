import { OneUploadPage } from "@/features/portal/uploads/one-upload";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <OneUploadPage id={Number((await params).id)} />;
}
