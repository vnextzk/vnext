import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useTranslation } from "react-i18next";

interface FunnelChartProps {
  title: string;
  data: Array<{ name: string; value: number; color: string }>;
  isLoading?: boolean;
}

export function FunnelChart({ title, data, isLoading = false }: FunnelChartProps) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[200px] w-full" />
        </CardContent>
      </Card>
    );
  }

  const maxValue = data.length > 0 ? data[0].value : 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {data.map((item, index) => {
            const widthPercent = (item.value / maxValue) * 100;
            const conversionRate =
              index > 0 && data[index - 1].value > 0
                ? ((item.value / data[index - 1].value) * 100).toFixed(1)
                : null;

            return (
              <div key={item.name} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{item.name}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{item.value}</span>
                    {conversionRate && (
                      <span className="text-xs text-muted-foreground">({conversionRate}%)</span>
                    )}
                  </div>
                </div>
                <div className="h-8 w-full rounded-md bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-md transition-all duration-500"
                    style={{
                      width: `${widthPercent}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
        {data.length > 1 && (
          <div className="mt-4 text-center text-xs text-muted-foreground">
            {t("charts.totalConversionRate", {
              rate: ((data[data.length - 1].value / data[0].value) * 100).toFixed(1),
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
