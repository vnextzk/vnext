import i18n from "@/i18n";
import { AxiosError } from "axios";
import { toast } from "sonner";

export function handleServerError(error: unknown) {
  if (import.meta.env.DEV) {
    console.log(error);
  }

  let errMsg = i18n.t("errors.serverDefault");

  if (error instanceof AxiosError) {
    const errData = error.response?.data;
    if (errData?.error?.message) {
      errMsg = errData.error.message;
    } else if (typeof errData?.title === "string" && errData.title.length > 0) {
      errMsg = errData.title;
    }
  }

  toast.error(errMsg);
}
