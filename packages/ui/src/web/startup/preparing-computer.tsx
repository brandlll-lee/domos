import { brandCharacter } from "@domos/ui/characters";
import { Loading } from "@domos/ui/loading";
import { t, useLocale } from "@domos/ui/use-locale";
import { Character } from "../character.tsx";
import { ComputerIllustration } from "./computer-illustration.tsx";
import "./preparing-computer.css";

export function PreparingComputer() {
  useLocale();
  return (
    <div aria-hidden="true">
      <ComputerIllustration className="preparing-computer">
        <div className="preparing-viewport">
          <div className="preparing-camera">
            <Character {...brandCharacter} state="idle" />
          </div>
        </div>
        <div className="preparing-loading">
          <Loading label={t("正在准备电脑")} inline />
        </div>
      </ComputerIllustration>
    </div>
  );
}
