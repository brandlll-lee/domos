import { ChoicePicker } from "@domos/ui/picker";
import { useTheme } from "@domos/ui/theme";
import { themePreference } from "@domos/ui/tokens";
import { t, useLocale } from "@domos/ui/use-locale";

export function AppearancePicker() {
  useLocale();
  const theme = useTheme();
  return (
    <div className="appearance-picker">
      <ChoicePicker
        label={t("外观")}
        size="small"
        value={theme.preference}
        onValueChange={(value) => theme.select(themePreference(value))}
        items={[
          { value: "system", label: t("跟随系统") },
          { value: "light", label: t("浅色") },
          { value: "dark", label: t("深色") },
        ]}
      />
      {theme.error && (
        <p className="alert" role="alert">
          {t("外观已应用，但未能保存。")}
        </p>
      )}
    </div>
  );
}
