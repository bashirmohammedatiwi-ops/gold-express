"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";

export function SignOutButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const signOut = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSettled: () => {
      client.clear();
      router.replace("/login");
      router.refresh();
    },
  });
  // عند الخروج من صفحة الدخول نفسها لا يتغير العنوان، فنعيد قراءة حالة الجلسة
  useEffect(() => {
    if (signOut.isSuccess) client.resetQueries({ queryKey: ["me"] });
  }, [signOut.isSuccess, client]);
  return (
    <Button
      variant="quiet"
      // يخرج من الشاشة، فيُسأل أولاً عما لم يُحفظ
      data-opens
      busy={signOut.isPending}
      onClick={() => signOut.mutate()}
      className={className}
    >
      {children}
    </Button>
  );
}
