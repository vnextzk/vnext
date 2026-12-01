import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useSearch } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { AuthLayout } from "../auth-layout";
import { UserAuthForm } from "./components/user-auth-form";

export function SignIn() {
  const { t } = useTranslation();
  const { redirect } = useSearch({ from: "/(auth)/sign-in" });

  return (
    <AuthLayout>
      <Card className="shadow-sm">
        <CardHeader className="space-y-1">
          <CardTitle className="text-lg tracking-tight">{t("auth.title")}</CardTitle>
          <CardDescription>{t("auth.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <UserAuthForm redirectTo={redirect} />
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
