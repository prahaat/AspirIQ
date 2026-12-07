import * as Crypto from "expo-crypto";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  importSyntheticQuestionsIntoStandaloneStorage,
  openStandaloneStorage,
} from "../storage/standalone";
import {
  createLocalPracticeSnapshot,
  loadLocalPracticeHistory,
  loadLocalPracticeQuestions,
  saveLocalPracticeAttempt,
  type LocalPracticeDatabase,
  type LocalPracticeQuestion,
  type PracticeHistoryItem,
} from "./localPractice";
import {
  scoreStandaloneAttempt,
  type StandaloneResult,
  type StandaloneTestSnapshot,
} from "./scoring";

type Screen = "home" | "question" | "result";

const palette = {
  light: {
    background: "#F5F7FC",
    surface: "#FFFFFF",
    text: "#14233E",
    muted: "#4F607B",
    border: "#DCE4F1",
    accent: "#1C50B8",
    accentText: "#FFFFFF",
    selected: "#E8F0FF",
    warning: "#7A4B00",
    danger: "#A12622",
  },
  dark: {
    background: "#0D1424",
    surface: "#192338",
    text: "#F4F7FF",
    muted: "#C0CBE0",
    border: "#35445E",
    accent: "#AFC8FF",
    accentText: "#0D1424",
    selected: "#263B5D",
    warning: "#FFD58A",
    danger: "#FFAAA5",
  },
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function ActionButton({
  label,
  onPress,
  colors,
  disabled = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  colors: (typeof palette)["light"];
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: secondary ? colors.surface : colors.accent,
          borderColor: colors.accent,
          opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          { color: secondary ? colors.accent : colors.accentText },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function StandalonePracticeApp() {
  const dark = useColorScheme() === "dark";
  const colors = dark ? palette.dark : palette.light;
  const [database, setDatabase] = useState<LocalPracticeDatabase | null>(null);
  const [history, setHistory] = useState<PracticeHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [screen, setScreen] = useState<Screen>("home");
  const [allowUnverified, setAllowUnverified] = useState(false);
  const [questions, setQuestions] = useState<LocalPracticeQuestion[]>([]);
  const [snapshot, setSnapshot] = useState<StandaloneTestSnapshot | null>(null);
  const [responses, setResponses] = useState<Record<string, string | null>>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState<StandaloneResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function initialize() {
      setLoading(true);
      setLoadError(null);
      try {
        const openedDatabase = await openStandaloneStorage();
        await importSyntheticQuestionsIntoStandaloneStorage();
        const recentHistory = loadLocalPracticeHistory(openedDatabase);
        if (active) {
          setDatabase(openedDatabase);
          setHistory(recentHistory);
        }
      } catch (error) {
        if (active) setLoadError(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialize();
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  function startPractice() {
    if (!database) return;
    setActionError(null);
    try {
      const availableQuestions = loadLocalPracticeQuestions(database);
      const nextSnapshot = createLocalPracticeSnapshot(
        availableQuestions,
        allowUnverified,
      );
      const eligibleIds = new Set(
        nextSnapshot.questions.map((question) => question.id),
      );
      setQuestions(
        availableQuestions.filter((question) => eligibleIds.has(question.id)),
      );
      setSnapshot(nextSnapshot);
      setResponses(
        Object.fromEntries(
          nextSnapshot.questions.map((question) => [question.id, null]),
        ),
      );
      setCurrentIndex(0);
      setResult(null);
      setScreen("question");
    } catch (error) {
      setActionError(
        error instanceof Error &&
          error.message === "No eligible questions for standalone practice"
          ? "No reviewed questions are available. Turn on Include unverified examples to practice with the synthetic set."
          : errorMessage(error),
      );
    }
  }

  function finishPractice() {
    if (!database || !snapshot) return;
    setActionError(null);
    try {
      const savedResponses = snapshot.questions.map((question) => ({
        questionId: question.id,
        optionId: responses[question.id] ?? null,
      }));
      const scoredResult = scoreStandaloneAttempt(snapshot, savedResponses);
      saveLocalPracticeAttempt(database, {
        id: Crypto.randomUUID(),
        createdAt: new Date().toISOString(),
        snapshot,
        responses: savedResponses,
        result: scoredResult,
      });
      setHistory(loadLocalPracticeHistory(database));
      setResult(scoredResult);
      setScreen("result");
    } catch (error) {
      setActionError(
        `Could not save this result. Your answers are still on this screen. ${errorMessage(error)}`,
      );
    }
  }

  const currentQuestion = questions[currentIndex];
  const currentResponse = currentQuestion
    ? (responses[currentQuestion.id] ?? null)
    : null;

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, { backgroundColor: colors.background }]}
      >
        <StatusBar style={dark ? "light" : "dark"} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.brand}>
            <Image
              source={require("../../assets/icon.png")}
              style={styles.logo}
              accessibilityLabel="AspirIQ logo"
            />
            <View>
              <Text style={[styles.name, { color: colors.text }]}>AspirIQ</Text>
              <Text style={[styles.tagline, { color: colors.muted }]}>
                Learn. Practice. Achieve.
              </Text>
            </View>
          </View>

          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[styles.body, { color: colors.muted }]}>
                Opening local practice storage…
              </Text>
            </View>
          ) : loadError ? (
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text
                accessibilityRole="header"
                style={[styles.cardTitle, { color: colors.text }]}
              >
                Local storage is unavailable
              </Text>
              <Text style={[styles.body, { color: colors.muted }]}>
                Practice was not started and existing data was not reset.
                Resolve the storage problem, then retry.
              </Text>
              <Text style={[styles.error, { color: colors.danger }]}>
                {loadError}
              </Text>
              <ActionButton
                label="Retry"
                onPress={() => setLoadAttempt((attempt) => attempt + 1)}
                colors={colors}
              />
            </View>
          ) : screen === "home" ? (
            <HomeScreen
              colors={colors}
              allowUnverified={allowUnverified}
              onToggleUnverified={setAllowUnverified}
              onStart={startPractice}
              history={history}
              actionError={actionError}
              disabled={!database}
            />
          ) : screen === "question" && currentQuestion && snapshot ? (
            <QuestionScreen
              colors={colors}
              question={currentQuestion}
              currentIndex={currentIndex}
              total={questions.length}
              selectedOptionId={currentResponse}
              onSelect={(optionId) =>
                setResponses((current) => ({
                  ...current,
                  [currentQuestion.id]: optionId,
                }))
              }
              onPrevious={() => setCurrentIndex((index) => index - 1)}
              onNext={() => setCurrentIndex((index) => index + 1)}
              onFinish={finishPractice}
              actionError={actionError}
            />
          ) : screen === "result" && result && snapshot ? (
            <ResultScreen
              colors={colors}
              result={result}
              questions={questions}
              snapshot={snapshot}
              responses={responses}
              onHome={() => {
                setActionError(null);
                setScreen("home");
              }}
            />
          ) : null}

          <Text style={[styles.footer, { color: colors.muted }]}>
            Developed by PKBDigital Solutions
          </Text>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function HomeScreen({
  colors,
  allowUnverified,
  onToggleUnverified,
  onStart,
  history,
  actionError,
  disabled,
}: {
  colors: (typeof palette)["light"];
  allowUnverified: boolean;
  onToggleUnverified: (value: boolean) => void;
  onStart: () => void;
  history: readonly PracticeHistoryItem[];
  actionError: string | null;
  disabled: boolean;
}) {
  return (
    <>
      <Text style={[styles.eyebrow, { color: colors.accent }]}>
        OFFLINE PRACTICE · PREVIEW
      </Text>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        Practice with sample questions.
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        Works without an account or internet. Results are saved on this device
        and are unofficial; they are not exam-accurate or competitive results.
      </Text>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.cardTitle, { color: colors.text }]}
        >
          Sample content only
        </Text>
        <Text style={[styles.body, { color: colors.muted }]}>
          The included synthetic examples are pending review and excluded by
          default. Turn on the option below only if you want to practice with
          unverified examples.
        </Text>
        <View style={styles.switchRow}>
          <View style={styles.switchLabel}>
            <Text style={[styles.optionTitle, { color: colors.text }]}>
              Include unverified examples
            </Text>
            <Text style={[styles.caption, { color: colors.muted }]}>
              Every included question and the result will be labeled unverified.
            </Text>
          </View>
          <Switch
            accessibilityLabel="Include unverified synthetic examples"
            accessibilityRole="switch"
            accessibilityState={{ checked: allowUnverified }}
            value={allowUnverified}
            onValueChange={onToggleUnverified}
            trackColor={{ true: colors.accent, false: colors.border }}
          />
        </View>
        <ActionButton
          label="Start practice"
          onPress={onStart}
          colors={colors}
          disabled={disabled}
        />
        {actionError ? (
          <Text style={[styles.error, { color: colors.danger }]}>
            {actionError}
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.cardTitle, { color: colors.text }]}
        >
          Recent local practice
        </Text>
        {history.length === 0 ? (
          <Text style={[styles.body, { color: colors.muted }]}>
            Completed attempts will appear here.
          </Text>
        ) : (
          history.map((attempt) => (
            <View
              key={attempt.id}
              style={[styles.historyRow, { borderTopColor: colors.border }]}
            >
              <View style={styles.historyText}>
                <Text style={[styles.optionTitle, { color: colors.text }]}>
                  {attempt.correctCount}/{attempt.questionCount} correct
                  {attempt.containsUnverified
                    ? " · unverified"
                    : " · unofficial"}
                </Text>
                <Text style={[styles.caption, { color: colors.muted }]}>
                  {new Date(attempt.createdAt).toLocaleString()}
                  {` · ${attempt.incorrectCount} incorrect · ${attempt.skippedCount} skipped`}
                </Text>
              </View>
            </View>
          ))
        )}
      </View>
    </>
  );
}

function QuestionScreen({
  colors,
  question,
  currentIndex,
  total,
  selectedOptionId,
  onSelect,
  onPrevious,
  onNext,
  onFinish,
  actionError,
}: {
  colors: (typeof palette)["light"];
  question: LocalPracticeQuestion;
  currentIndex: number;
  total: number;
  selectedOptionId: string | null;
  onSelect: (optionId: string | null) => void;
  onPrevious: () => void;
  onNext: () => void;
  onFinish: () => void;
  actionError: string | null;
}) {
  return (
    <>
      <Text style={[styles.eyebrow, { color: colors.accent }]}>
        QUESTION {currentIndex + 1} OF {total}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Text style={[styles.caption, { color: colors.warning }]}>
          {question.sourceTitle} · pending review · unverified
        </Text>
        <Text
          accessibilityRole="header"
          style={[styles.questionTitle, { color: colors.text }]}
        >
          {question.prompt}
        </Text>
        {question.options.map((option, index) => {
          const selected = selectedOptionId === option.id;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => onSelect(option.id)}
              style={({ pressed }) => [
                styles.option,
                {
                  backgroundColor: selected ? colors.selected : colors.surface,
                  borderColor: selected ? colors.accent : colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <Text style={[styles.optionIndex, { color: colors.accent }]}>
                {String.fromCharCode(65 + index)}
              </Text>
              <Text style={[styles.optionText, { color: colors.text }]}>
                {option.text}
              </Text>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={() => onSelect(null)}
          style={styles.skipButton}
        >
          <Text
            style={[
              styles.skipText,
              {
                color: selectedOptionId === null ? colors.accent : colors.muted,
              },
            ]}
          >
            Skip this question
          </Text>
        </Pressable>
      </View>
      {actionError ? (
        <Text style={[styles.error, { color: colors.danger }]}>
          {actionError}
        </Text>
      ) : null}
      <View style={styles.navigation}>
        {currentIndex > 0 ? (
          <ActionButton
            label="Previous"
            onPress={onPrevious}
            colors={colors}
            secondary
          />
        ) : (
          <View style={styles.navigationSpacer} />
        )}
        {currentIndex < total - 1 ? (
          <ActionButton label="Next" onPress={onNext} colors={colors} />
        ) : (
          <ActionButton
            label="Finish practice"
            onPress={onFinish}
            colors={colors}
          />
        )}
      </View>
      <Text style={[styles.caption, { color: colors.muted }]}>
        Unanswered questions are counted as skipped. Your local result is
        unofficial.
      </Text>
    </>
  );
}

function ResultScreen({
  colors,
  result,
  questions,
  snapshot,
  responses,
  onHome,
}: {
  colors: (typeof palette)["light"];
  result: StandaloneResult;
  questions: readonly LocalPracticeQuestion[];
  snapshot: StandaloneTestSnapshot;
  responses: Readonly<Record<string, string | null>>;
  onHome: () => void;
}) {
  const resultById = new Map(
    result.questions.map((question) => [question.questionId, question]),
  );
  const snapshotById = new Map(
    snapshot.questions.map((question) => [question.id, question]),
  );

  return (
    <>
      <Text style={[styles.eyebrow, { color: colors.accent }]}>
        UNOFFICIAL RESULT
      </Text>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
      >
        {result.correctCount}/{result.questions.length} correct
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>
        {result.correctCount} correct · {result.incorrectCount} incorrect ·{" "}
        {result.skippedCount} skipped
      </Text>
      <Text style={[styles.caption, { color: colors.warning }]}>
        {result.containsUnverified
          ? "Contains unverified sample questions. This is not an authoritative or exam-accurate score."
          : "This is a local practice result, not an authoritative score."}
      </Text>
      <ActionButton
        label="Back to practice home"
        onPress={onHome}
        colors={colors}
      />
      {questions.map((question, index) => {
        const questionResult = resultById.get(question.id);
        const questionSnapshot = snapshotById.get(question.id);
        const correctOption = question.options.find(
          (option) => option.id === question.correctOptionId,
        );
        const selectedOption = question.options.find(
          (option) => option.id === responses[question.id],
        );
        if (!questionResult || !questionSnapshot || !correctOption) {
          throw new Error(
            `Practice review data is incomplete for ${question.id}`,
          );
        }
        return (
          <View
            key={question.id}
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.caption, { color: colors.warning }]}>
              Question {index + 1} ·{" "}
              {questionSnapshot.verification === "unverified"
                ? "Unverified"
                : "Reviewed"}
            </Text>
            <Text style={[styles.optionTitle, { color: colors.text }]}>
              {question.prompt}
            </Text>
            <Text style={[styles.body, { color: colors.muted }]}>
              Result: {questionResult.outcome}
            </Text>
            <Text style={[styles.body, { color: colors.muted }]}>
              Your answer: {selectedOption?.text ?? "Skipped"}
            </Text>
            <Text style={[styles.body, { color: colors.muted }]}>
              Correct answer: {correctOption.text}
            </Text>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 24 },
  centered: { alignItems: "center", gap: 12, paddingVertical: 48 },
  brand: { flexDirection: "row", alignItems: "center", marginBottom: 36 },
  logo: { width: 56, height: 56, borderRadius: 14, marginRight: 14 },
  name: { fontSize: 24, fontWeight: "700" },
  tagline: { fontSize: 14, marginTop: 2 },
  eyebrow: { fontSize: 13, fontWeight: "700", letterSpacing: 1.1 },
  title: { fontSize: 30, fontWeight: "700", lineHeight: 38, marginTop: 12 },
  body: { fontSize: 15, lineHeight: 23, marginTop: 12 },
  caption: { fontSize: 13, lineHeight: 19, marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 18, padding: 18, marginTop: 20 },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  switchRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    marginVertical: 18,
  },
  switchLabel: { flex: 1 },
  optionTitle: { fontSize: 15, fontWeight: "600", lineHeight: 22 },
  button: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 48,
    minWidth: 132,
    paddingHorizontal: 18,
    paddingVertical: 12,
    marginTop: 12,
  },
  buttonText: { fontSize: 15, fontWeight: "700" },
  error: { fontSize: 14, lineHeight: 21, marginTop: 12 },
  historyRow: { borderTopWidth: 1, paddingTop: 12, marginTop: 12 },
  historyText: { flex: 1 },
  questionTitle: {
    fontSize: 21,
    fontWeight: "700",
    lineHeight: 29,
    marginTop: 12,
  },
  option: {
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    marginTop: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  optionIndex: { fontSize: 15, fontWeight: "700", marginRight: 12 },
  optionText: { flex: 1, fontSize: 15, lineHeight: 22 },
  skipButton: { alignSelf: "flex-start", marginTop: 18, paddingVertical: 8 },
  skipText: { fontSize: 14, fontWeight: "600" },
  navigation: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
  },
  navigationSpacer: { minWidth: 132 },
  footer: { fontSize: 13, marginTop: 40, textAlign: "center" },
});
