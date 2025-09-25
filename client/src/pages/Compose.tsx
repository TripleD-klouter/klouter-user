import { PostComposer } from "@/components/PostComposer";

export default function Compose() {
  return (
    <div className="p-6">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">Compose Post</h1>
        <p className="text-muted-foreground">Create and schedule your social media content.</p>
      </div>
      <PostComposer />
    </div>
  );
}