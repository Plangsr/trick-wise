import { PostDetailClient } from "@/app/components/PostDetailClient";

export const metadata = {
  title: "รายละเอียดทริกและรีวิว",
};

export default async function PostDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PostDetailClient postId={id} />;
}
