import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { getMe, loginAdmin, setGatewayAdminCookie } from "@/lib/auth-api";
import { useAuthStore } from "@/stores/auth-store";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { z } from "zod";

type FormData = {
  username: string;
  password: string;
};

export function UserAuthForm({ redirectTo }: { redirectTo?: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const setAdmin = useAuthStore((s) => s.setAdmin);
  const formSchema = z.object({
    username: z.string().min(1, t("auth.usernameRequired")),
    password: z.string().min(1, t("auth.passwordRequired")),
  });

  // Check existing session after returning from the gateway redirect.
  useEffect(() => {
    getMe()
      .then((data) => {
        setAdmin(data.admin);
        router.navigate({ to: redirectTo || "/" });
      })
      .catch(() => {});
  }, [redirectTo, router, setAdmin]);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: { username: "", password: "" },
  });

  const mutation = useMutation({
    mutationFn: loginAdmin,
    onSuccess: (data) => {
      setAdmin(data.admin);
      if (data.bypass_token) setGatewayAdminCookie(data.bypass_token);
      toast.success(t("auth.loginSuccess"));
      router.navigate({ to: redirectTo || "/" });
    },
    onError: () => {
      toast.error(t("auth.invalidCredentials"));
    },
  });

  function onSubmit(values: FormData) {
    mutation.mutate(values);
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="username"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("auth.username")}</FormLabel>
              <FormControl>
                <Input placeholder={t("auth.usernamePlaceholder")} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("auth.password")}</FormLabel>
              <FormControl>
                <Input type="password" placeholder={t("auth.passwordPlaceholder")} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" className="w-full" disabled={mutation.isPending}>
          {mutation.isPending ? t("auth.signingIn") : t("auth.signIn")}
        </Button>
      </form>
    </Form>
  );
}
