import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import {
  GRADE_RANGES,
  gradingIsIdentity,
  isGradeNeutral,
} from "../develop/grading";
import type { Grade, GradeRange, GradingSet } from "../develop/grading";
import { ValueSlider } from "./ValueSlider";

const RAINBOW =
  "linear-gradient(90deg, hsl(0 90% 55%), hsl(60 90% 55%), hsl(120 90% 48%), hsl(180 90% 48%), hsl(240 90% 62%), hsl(300 90% 58%), hsl(360 90% 55%))";
const DARK_TO_LIGHT = "linear-gradient(90deg, #151515, #7a7a7a 50%, #f4f4f4)";

interface ColorWheelsProps {
  grading: GradingSet;
  onGrade: (
    range: GradeRange,
    patch: Partial<Grade>,
    key: string,
    discrete?: boolean,
  ) => void;
  onReset: () => void;
}

export function ColorWheels({ grading, onGrade, onReset }: ColorWheelsProps) {
  const [range, setRange] = useState<GradeRange>("shadows");
  const wheelRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const grade = grading[range];
  const info =
    GRADE_RANGES.find((item) => item.id === range) ?? GRADE_RANGES[0];

  // where the puck sits: the hue is its direction from the centre, and the amount is its distance
  const radians = (grade.h * Math.PI) / 180;
  const reach = grade.a / 100;
  const puck = {
    left: `${50 + Math.cos(radians) * reach * 50}%`,
    top: `${50 - Math.sin(radians) * reach * 50}%`,
  };

  const pick = (event: { clientX: number; clientY: number }): void => {
    const box = wheelRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return;
    const dx = (event.clientX - (box.left + box.width / 2)) / (box.width / 2);
    const dy = -(event.clientY - (box.top + box.height / 2)) / (box.height / 2);
    let degrees = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (degrees < 0) degrees += 360;
    onGrade(
      range,
      {
        h: Math.round(degrees) % 360,
        a: Math.round(Math.min(1, Math.hypot(dx, dy)) * 100),
      },
      "wheel",
    );
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    pick(event);
  };
  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragging.current) pick(event);
  };
  const handleUp = () => {
    dragging.current = false;
  };

  return (
    <div className="wheels">
      <div className="curve-tabs" role="group" aria-label="Tonal range">
        {GRADE_RANGES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="seg"
            aria-pressed={range === item.id}
            onClick={() => setRange(item.id)}
          >
            {item.label}
            {!isGradeNeutral(grading[item.id]) && (
              <span
                className="curve-dot"
                style={{ background: `hsl(${grading[item.id].h} 85% 60%)` }}
                aria-label=" (edited)"
              />
            )}
          </button>
        ))}
      </div>
      <p className="range-hint">{info.hint}</p>

      {/* the wheel is a shortcut for the mouse: the Hue and Amount sliders below do the same job for the keyboard */}
      <div
        ref={wheelRef}
        className="wheel"
        aria-hidden="true"
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        onDoubleClick={() =>
          onGrade(range, { h: 0, a: 0, l: 0 }, "reset", true)
        }
      >
        <span className="wheel-puck" style={puck} />
      </div>

      <ValueSlider
        id={`grade-${range}-hue`}
        label="Hue"
        value={grade.h}
        min={0}
        max={360}
        step={1}
        decimals={0}
        resettable={false}
        gradient={RAINBOW}
        onChange={(value) => onGrade(range, { h: value }, "hue")}
        onReset={() => undefined}
      />
      <ValueSlider
        id={`grade-${range}-amount`}
        label="Amount"
        value={grade.a}
        min={0}
        max={100}
        step={1}
        decimals={0}
        gradient={`linear-gradient(90deg, #8a8a8a, hsl(${grade.h} 90% 55%))`}
        onChange={(value) => onGrade(range, { a: value }, "amount")}
        onReset={() => onGrade(range, { a: 0 }, "amount-reset", true)}
      />
      <ValueSlider
        id={`grade-${range}-lum`}
        label="Luminance"
        value={grade.l}
        min={-100}
        max={100}
        step={1}
        decimals={0}
        gradient={DARK_TO_LIGHT}
        onChange={(value) => onGrade(range, { l: value }, "lum")}
        onReset={() => onGrade(range, { l: 0 }, "lum-reset", true)}
      />

      <div className="crop-actions">
        <button
          type="button"
          disabled={isGradeNeutral(grade)}
          onClick={() => onGrade(range, { h: 0, a: 0, l: 0 }, "reset", true)}
        >
          Reset this wheel
        </button>
        <button
          type="button"
          className="ghost"
          disabled={gradingIsIdentity(grading)}
          onClick={onReset}
        >
          Reset all grading
        </button>
      </div>
      <p className="muted">
        Drag the dot on the wheel to choose a tint: its direction is the color
        and its distance is the strength. Double-click the wheel to reset it.
      </p>
    </div>
  );
}
