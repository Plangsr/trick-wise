import { SubmitPostForm } from "@/app/components/SubmitPostForm";

export const metadata = {
  title: "แก้ไขโพสต์ทริก",
};

export default async function EditPostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <SubmitPostForm mode="edit" postId={id} />;
}
