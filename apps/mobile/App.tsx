import { StatusBar } from "expo-status-bar";
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

export default function App() {
  const dark = useColorScheme() === "dark";
  const colors = dark
    ? {
        background: "#0D1424",
        surface: "#192338",
        text: "#F4F7FF",
        muted: "#C0CBE0",
        border: "#35445E",
        accent: "#AFC8FF",
      }
    : {
        background: "#F5F7FC",
        surface: "#FFFFFF",
        text: "#14233E",
        muted: "#4F607B",
        border: "#DCE4F1",
        accent: "#1C50B8",
      };

  return (
    <SafeAreaProvider>
      <SafeAreaView
        style={[styles.root, { backgroundColor: colors.background }]}
      >
        <StatusBar style={dark ? "light" : "dark"} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.brand}>
            <Image
              source={require("./assets/icon.png")}
              style={styles.logo}
              accessibilityLabel="AspirIQ logo"
            />
            <View style={styles.brandText}>
              <Text style={[styles.name, { color: colors.text }]}>AspirIQ</Text>
              <Text style={[styles.tagline, { color: colors.muted }]}>
                Learn. Practice. Achieve.
              </Text>
            </View>
          </View>

          <Text style={[styles.eyebrow, { color: colors.accent }]}>
            MOBILE PREVIEW
          </Text>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.text }]}
          >
            Your preparation journey starts here.
          </Text>
          <Text style={[styles.description, { color: colors.muted }]}>
            This early build establishes the mobile app. Practice tests and
            student data are not available yet.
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
              What comes next
            </Text>
            <Text style={[styles.cardText, { color: colors.muted }]}>
              Offline practice, question review and optional cloud backup are
              planned. No account or server is required to open this preview.
            </Text>
          </View>
          <Text style={[styles.footer, { color: colors.muted }]}>
            Developed by PKBDigital Solutions
          </Text>
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingVertical: 28 },
  brand: { flexDirection: "row", alignItems: "center", marginBottom: 56 },
  logo: { width: 64, height: 64, borderRadius: 16 },
  brandText: { marginLeft: 14, flex: 1 },
  name: { fontSize: 24, fontWeight: "700" },
  tagline: { fontSize: 14, marginTop: 2 },
  eyebrow: { fontSize: 13, fontWeight: "700", letterSpacing: 1.2 },
  title: { fontSize: 32, fontWeight: "700", lineHeight: 40, marginTop: 14 },
  description: { fontSize: 16, lineHeight: 25, marginTop: 16 },
  card: { borderWidth: 1, borderRadius: 18, padding: 20, marginTop: 32 },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  cardText: { fontSize: 15, lineHeight: 23, marginTop: 10 },
  footer: { fontSize: 13, marginTop: "auto", paddingTop: 48 },
});
