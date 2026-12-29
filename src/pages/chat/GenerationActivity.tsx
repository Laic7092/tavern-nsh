import { effect, signal, Text, View } from "nsh";
import {
  generationStartedAt,
  generationStatus,
  generationSteps,
  sending,
  streamingText,
} from "../../store";

export function GenerationActivity(props: {
  statusTestID?: string;
  stepsTestID?: string;
}) {
  const now = signal(Date.now());
  effect(() => {
    const active = sending();
    if (!active) return;
    const timer = setInterval(() => now.set(Date.now()), 1000);
    return () => clearInterval(timer);
  });
  const steps = () => generationSteps();
  const elapsed = () => {
    const started = generationStartedAt();
    if (!started) return 0;
    return Math.max(0, Math.floor((now() - started) / 1000));
  };
  const statusText = () => {
    const explicit = generationStatus();
    if (explicit) return explicit;
    const running = steps().find((step) => step.status === "running");
    if (running) return `正在${running.label}：${running.detail}`;
    if (streamingText()) return "正在生成回复…";
    return sending() ? "正在思考…" : "";
  };
  return (
    <View class="gap-1.5">
      {statusText() ? (
        <View class="flex-row items-center gap-2">
          <Text
            testID={props.statusTestID ?? "generation-status"}
            class="text-xs font-medium text-muted-foreground"
          >
            {statusText()}
          </Text>
          {sending() || elapsed() > 0 ? (
            <Text
              testID="generation-elapsed"
              class="text-xs text-muted-foreground"
            >
              {elapsed()}s
            </Text>
          ) : null}
        </View>
      ) : null}
      {steps().length > 0 ? (
        <View
          testID={props.stepsTestID ?? "generation-steps"}
          class="gap-1 rounded-lg border border-border/70 bg-background/40 p-2"
        >
          {steps().map((step, index) => (
            <View class="flex-row items-start gap-1.5">
              <Text class="text-[11px] text-muted-foreground">
                {step.status === "done"
                  ? "✓"
                  : step.status === "error"
                    ? "✕"
                    : "•"}
              </Text>
              <Text
                testID={`generation-step-${index}`}
                class="flex-1 text-[11px] text-muted-foreground"
              >
                {step.label}
                {step.detail ? ` · ${step.detail}` : ""}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
