import { effect, signal, Text, View } from "nsh";
import {
  generationStartedAt,
  generationStatus,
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
  const elapsed = () => {
    const started = generationStartedAt();
    if (!started) return 0;
    return Math.max(0, Math.floor((now() - started) / 1000));
  };
  const statusText = () => {
    const explicit = generationStatus();
    if (explicit) return explicit;
    if (streamingText()) return "正在生成回复…";
    return sending() ? "正在思考…" : "";
  };
  return (
    <View class="gap-1.5">
      {statusText() ? (
        <View class="flex-row items-center gap-2">
          <Text
            testID={props.statusTestID ?? "generation-status"}
            class="text-footnote font-medium text-secondary-label"
          >
            {statusText()}
          </Text>
          {sending() || elapsed() > 0 ? (
            <Text
              testID="generation-elapsed"
              class="text-caption1 text-tertiary-label"
            >
              {elapsed()}s
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
