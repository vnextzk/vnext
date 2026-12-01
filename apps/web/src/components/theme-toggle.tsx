import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "../lib/theme.js";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  const cycleTheme = () => {
    if (theme === "system") setTheme("light");
    else if (theme === "light") setTheme("dark");
    else setTheme("system");
  };

  return (
    <button
      onClick={cycleTheme}
      aria-label="Toggle theme"
      className="group relative flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-foreground/[0.04] hover:text-foreground dark:hover:bg-white/[0.06]"
    >
      <Sun
        className={`h-4 w-4 absolute transition-all duration-500 text-foreground/80 ${
          theme === "light" ? "scale-100 rotate-0" : "scale-0 -rotate-90"
        }`}
      />
      <Moon
        className={`h-4 w-4 absolute transition-all duration-500 text-foreground/80 ${
          theme === "dark" ? "scale-100 rotate-0" : "scale-0 rotate-90"
        }`}
      />
      <Monitor
        className={`h-4 w-4 absolute transition-all duration-500 text-foreground/80 ${
          theme === "system" ? "scale-100 rotate-0" : "scale-0 -rotate-90"
        }`}
      />
    </button>
  );
}
