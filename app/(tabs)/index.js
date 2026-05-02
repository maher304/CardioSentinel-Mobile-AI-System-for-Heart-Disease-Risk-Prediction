import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import {
  Dimensions,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { useCallback, useEffect, useState } from "react";
import { LineChart } from "react-native-chart-kit";

const screenWidth = Dimensions.get("window").width;
const BLUE = "#2563eb";
const BLUE_DARK = "#1e40af";
const SURFACE = "#ffffff";
const TEXT_MUTED = "#64748b";

const getRiskTheme = (riskLevel) => {
  const level = String(riskLevel || "").toLowerCase();

  if (level.includes("high") || level.includes("critical")) {
    return {
      background: "#fee2e2",
      text: "#b91c1c",
      dot: "#ef4444",
    };
  }

  if (level.includes("medium") || level.includes("moderate")) {
    return {
      background: "#ffedd5",
      text: "#c2410c",
      dot: "#f97316",
    };
  }

  return {
    background: "#dcfce7",
    text: "#15803d",
    dot: "#22c55e",
  };
};

const formatConfidence = (value) => {
  if (value === null || value === undefined || value === "") {
    return "--";
  }

  const num = Number(value);

  if (Number.isNaN(num)) {
    return String(value);
  }

  return num <= 1 ? `${Math.round(num * 100)}%` : `${Math.round(num)}%`;
};

const formatDateTime = (value) => {
  if (!value) {
    return "--";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "--";
  }

  return date.toLocaleString();
};

export default function HomeScreen() {
  const [patientData, setPatientData] = useState([]);
  const [latest, setLatest] = useState(null);
  const [user, setUser] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [latestPrediction, setLatestPrediction] = useState(null);

  const [aiResult, setAiResult] = useState(null);
  const [aiExplanation, setAiExplanation] = useState(null);

  const loadUser = useCallback(async () => {
    const userData = await AsyncStorage.getItem("user");

    if (userData) {
      setUser(JSON.parse(userData));
    }
  }, []);

  const loadAIExplanation = useCallback(async (prediction) => {
    try {
      const res = await axios.post("http://192.168.0.53:5000/explain", {
        prediction,
      });

      if (res.data?.ai_explanation) {
        setAiExplanation(res.data.ai_explanation);
      }
    } catch (error) {
      console.log("EXPLAIN LOAD ERROR:", error.message);
    }
  }, []);

  const loadAIResult = useCallback(async () => {
    try {
      const stored = await AsyncStorage.getItem("ai_result");

      if (stored) {
        const parsed = JSON.parse(stored);
        setAiResult(parsed);
        loadAIExplanation(parsed);
      } else {
        setAiResult(null);
        setAiExplanation(null);
      }
    } catch (error) {
      console.log("AI LOAD ERROR:", error.message);
    }
  }, [loadAIExplanation]);

  const loadLatestPrediction = useCallback(async () => {
    try {
      const res = await axios.get(
        "http://192.168.0.53:5000/latest-prediction",
      );

      if (res.data?.data) {
        setLatestPrediction(res.data.data);
      } else {
        setLatestPrediction(null);
      }
    } catch (error) {
      console.log("LATEST PREDICTION ERROR:", error.message);
    }
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const res = await axios.get("http://192.168.0.53:5000/measurements");

      const data = res.data;
      console.log("DATA FROM API:", data);

      const now = new Date();

      // garder seulement les mesures dont le temps est passé
      const filtered = data.filter((m) => new Date(m.createdAt) <= now);

      // trier par date croissante
      filtered.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

      setPatientData(filtered);

      if (filtered.length > 0) {
        setLatest(filtered[filtered.length - 1]);
      } else {
        setLatest(null);
      }
    } catch (error) {
      console.log("API ERROR:", error.message);
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);

    try {
      await Promise.all([fetchData(), loadAIResult(), loadLatestPrediction()]);
    } finally {
      setRefreshing(false);
    }
  }, [fetchData, loadAIResult, loadLatestPrediction]);

  useEffect(() => {
    fetchData();
    loadUser();
    loadAIResult();
    loadLatestPrediction();

    /* const interval = setInterval(() => {
      fetchData();
      loadAIResult(); // refresh IA aussi
    }, 5000);*/

    //return () => clearInterval(interval);
  }, [fetchData, loadAIResult, loadLatestPrediction, loadUser]);

  const chartData = {
    labels: patientData.map((_, i) => `${i + 1}`),
    datasets: [
      {
        data: patientData.map((d) => d.heartRate || 0),
      },
    ],
  };

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={BLUE}
            colors={[BLUE]}
          />
        }
      >
        <View style={styles.heroBackground}>
          <View style={styles.heroBlobTop} />
          <View style={styles.heroBlobBottom} />
        </View>

        {/* HEADER */}
        <View style={styles.header}>
          <View style={styles.headerTextBlock}>
            <Text style={styles.eyebrow}>HEALTH MONITOR</Text>
            <Text style={styles.hello}>Hello {user ? user.name : "User"}</Text>
            <Text style={styles.subtitle}>Your health summary today</Text>
          </View>

          <View style={styles.profileContainer}></View>
        </View>

        {latestPrediction && (
          <View style={styles.latestPredictionCard}>
            <View style={styles.aiHeader}>
              <View>
                <Text style={styles.sectionKicker}>LATEST SAVE</Text>
                <Text style={styles.sectionTitle}>Last Prediction Saved</Text>
              </View>

              <View
                style={[
                  styles.riskBadge,
                  {
                    backgroundColor: getRiskTheme(
                      latestPrediction.risk_level,
                    ).background,
                  },
                ]}
              >
                <View
                  style={[
                    styles.riskDot,
                    { backgroundColor: getRiskTheme(latestPrediction.risk_level).dot },
                  ]}
                />
                <Text
                  style={[
                    styles.riskBadgeText,
                    { color: getRiskTheme(latestPrediction.risk_level).text },
                  ]}
                >
                  {latestPrediction.risk_level || "Unknown"}
                </Text>
              </View>
            </View>

            <View style={styles.latestPredictionRow}>
              <View style={styles.latestPredictionMain}>
                <Text style={styles.aiPredictionLabel}>Prediction</Text>
                <Text style={styles.aiPredictionValue}>
                  {latestPrediction.prediction_label || "--"}
                </Text>
              </View>

              <View style={styles.latestPredictionMeta}>
                <Text style={styles.aiGridLabel}>Saved</Text>
                <Text style={styles.aiGridValue}>
                  {formatDateTime(latestPrediction.createdAt)}
                </Text>
              </View>
            </View>

            <View style={styles.aiGrid}>
              <View style={[styles.aiGridItem, styles.aiGridItemLeft]}>
                <Text style={styles.aiGridLabel}>Confidence</Text>
                <Text style={styles.aiGridValue}>
                  {formatConfidence(latestPrediction.confidence)}
                </Text>
              </View>

              <View style={styles.aiGridItem}>
                <Text style={styles.aiGridLabel}>Risk score</Text>
                <Text style={styles.aiGridValue}>
                  {latestPrediction.risk_score ?? "--"}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* AI MODEL RESULT */}
        {aiResult && (
          <View style={styles.aiCard}>
            <View style={styles.aiHeader}>
              <View>
                <Text style={styles.sectionKicker}>AI PREDICTION</Text>
                <Text style={styles.sectionTitle}>Heart Disease Risk</Text>
              </View>

              <View
                style={[
                  styles.riskBadge,
                  {
                    backgroundColor: getRiskTheme(aiResult.risk_level)
                      .background,
                  },
                ]}
              >
                <View
                  style={[
                    styles.riskDot,
                    { backgroundColor: getRiskTheme(aiResult.risk_level).dot },
                  ]}
                />
                <Text
                  style={[
                    styles.riskBadgeText,
                    { color: getRiskTheme(aiResult.risk_level).text },
                  ]}
                >
                  {aiResult.risk_level || "Unknown"}
                </Text>
              </View>
            </View>

            <View style={styles.aiPredictionRow}>
              <View style={styles.aiPredictionMain}>
                <Text style={styles.aiPredictionLabel}>Prediction</Text>
                <Text style={styles.aiPredictionValue}>
                  {aiResult.prediction_label || "--"}
                </Text>
              </View>

              <View style={styles.aiScoreBox}>
                <Text style={styles.aiScoreLabel}>Risk score</Text>
                <Text style={styles.aiScoreValue}>
                  {aiResult.risk_score ?? "--"}
                </Text>
              </View>
            </View>

            <View style={styles.aiGrid}>
              <View style={[styles.aiGridItem, styles.aiGridItemLeft]}>
                <Text style={styles.aiGridLabel}>Confidence</Text>
                <Text style={styles.aiGridValue}>
                  {formatConfidence(aiResult.confidence)}
                </Text>
              </View>

              <View style={styles.aiGridItem}>
                <Text style={styles.aiGridLabel}>Risk level</Text>
                <Text style={styles.aiGridValue}>
                  {aiResult.risk_level || "--"}
                </Text>
              </View>
            </View>
          </View>
        )}

        {aiExplanation && (
          <View style={styles.aiAgentCard}>
            <Text style={styles.sectionKicker}>AI CARDIOLOGY ASSISTANT</Text>
            <Text style={styles.sectionTitle}>Clinical Explanation</Text>

            <Text style={styles.aiExplanationText}>
              {typeof aiExplanation === "string"
                ? aiExplanation
                : JSON.stringify(aiExplanation, null, 2)}
            </Text>
          </View>
        )}

        {/* CHART */}
        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.sectionKicker}>TREND</Text>
            <Text style={styles.chartTitle}>Today&apos;s Health Trends</Text>
          </View>
        </View>

        <View style={styles.chartCard}>
          {patientData.length > 0 && (
            <LineChart
              data={chartData}
              width={screenWidth - 40}
              height={210}
              chartConfig={{
                backgroundGradientFrom: SURFACE,
                backgroundGradientTo: SURFACE,
                decimalPlaces: 0,
                color: () => BLUE,
                labelColor: () => TEXT_MUTED,
                propsForDots: { r: "4", strokeWidth: "2", stroke: BLUE },
                propsForBackgroundLines: {
                  stroke: "#dbeafe",
                },
              }}
              bezier
              style={styles.chart}
            />
          )}
          {patientData.length === 0 && (
            <View style={styles.emptyState}>
              <Ionicons name="analytics-outline" size={24} color={BLUE} />
              <Text style={styles.emptyTitle}>No measurements yet</Text>
              <Text style={styles.emptyText}>
                The chart will appear as soon as your device sends data.
              </Text>
            </View>
          )}
        </View>

        {/* ALERT */}
        {latest && latest.heartRate > 100 && (
          <View style={styles.alertCard}>
            <View style={styles.alertIconWrap}>
              <Ionicons name="alert-circle-outline" size={22} color="#f59e0b" />
            </View>

            <View style={styles.alertContent}>
              <Text style={styles.alertText}>
                Your heart rate is higher than normal
              </Text>
              <Text style={styles.alertButton}>View details</Text>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/* STYLES */
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#eff6ff",
  },
  heroBackground: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 280,
    backgroundColor: "#eff6ff",
  },
  heroBlobTop: {
    position: "absolute",
    top: -80,
    right: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#bfdbfe",
    opacity: 0.55,
  },
  heroBlobBottom: {
    position: "absolute",
    top: 120,
    left: -90,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#dbeafe",
    opacity: 0.9,
  },
  aiAgentCard: {
    backgroundColor: "#ffffff",
    marginHorizontal: 20,
    marginTop: 16,
    padding: 18,
    borderRadius: 24,
    elevation: 4,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  latestPredictionCard: {
    backgroundColor: SURFACE,
    marginHorizontal: 20,
    marginTop: 16,
    padding: 18,
    borderRadius: 24,
    elevation: 4,
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  latestPredictionRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  latestPredictionMain: {
    flex: 1,
    paddingRight: 12,
  },
  latestPredictionMeta: {
    alignItems: "flex-end",
  },
  aiExplanationText: {
    marginTop: 12,
    color: "#0f172a",
    fontSize: 14,
    lineHeight: 20,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 54,
    alignItems: "center",
  },
  headerTextBlock: {
    flex: 1,
    paddingRight: 16,
  },
  eyebrow: {
    color: BLUE,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  hello: {
    fontSize: 30,
    fontWeight: "800",
    color: "#0f172a",
    letterSpacing: -0.4,
  },
  subtitle: {
    color: TEXT_MUTED,
    marginTop: 6,
    fontSize: 14,
  },
  heroCard: {
    marginHorizontal: 20,
    marginTop: 24,
    padding: 18,
    borderRadius: 26,
    backgroundColor: BLUE_DARK,
    overflow: "hidden",
    elevation: 5,
  },
  heroCardTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 22,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
  },
  heroSubtitle: {
    color: "#dbeafe",
    marginTop: 6,
    fontSize: 13,
    maxWidth: 250,
  },
  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#34d399",
    marginRight: 6,
  },
  liveChipText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
  },
  heroStatsRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  heroStat: {
    flex: 1,
  },
  heroDivider: {
    width: 1,
    height: 44,
    backgroundColor: "rgba(255,255,255,0.16)",
    marginHorizontal: 10,
  },
  heroStatValue: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "800",
  },
  heroStatValueSmall: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "800",
  },
  heroStatUnit: {
    fontSize: 14,
    fontWeight: "700",
    color: "#bfdbfe",
  },
  heroStatLabel: {
    color: "#bfdbfe",
    marginTop: 6,
    fontSize: 12,
    fontWeight: "600",
  },
  profileContainer: {
    position: "relative",
  },
  profile: {
    width: 45,
    height: 45,
    borderRadius: 50,
  },
  onlineDot: {
    width: 10,
    height: 10,
    backgroundColor: "#22c55e",
    borderRadius: 10,
    position: "absolute",
    bottom: 3,
    right: 3,
  },
  cardsContainer: {
    flexDirection: "row",
    paddingHorizontal: 20,
    marginTop: 18,
    justifyContent: "space-between",
    flexWrap: "wrap",
  },
  metricCard: {
    backgroundColor: SURFACE,
    width: (screenWidth - 56) / 3,
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 22,
    alignItems: "center",
    elevation: 3,
  },
  metricIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  metricValue: {
    fontSize: 18,
    fontWeight: "800",
    marginTop: 8,
    color: "#0f172a",
    textAlign: "center",
  },
  metricUnitInline: {
    fontSize: 12,
    color: TEXT_MUTED,
    fontWeight: "700",
  },
  metricUnit: {
    fontSize: 11,
    color: TEXT_MUTED,
    marginTop: 2,
    fontWeight: "700",
  },
  metricLabel: {
    marginTop: 5,
    fontSize: 12,
    color: TEXT_MUTED,
    textAlign: "center",
    fontWeight: "600",
  },
  aiCard: {
    backgroundColor: SURFACE,
    marginHorizontal: 20,
    marginTop: 18,
    padding: 18,
    borderRadius: 24,
    elevation: 4,
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  aiHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 18,
  },
  sectionKicker: {
    color: BLUE,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  riskBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  riskDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  riskBadgeText: {
    fontSize: 12,
    fontWeight: "800",
  },
  aiPredictionRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  aiPredictionMain: {
    flex: 1,
  },
  aiPredictionLabel: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginBottom: 4,
    fontWeight: "600",
  },
  aiPredictionValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0f172a",
  },
  aiScoreBox: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    alignItems: "center",
    minWidth: 92,
  },
  aiScoreLabel: {
    fontSize: 11,
    color: TEXT_MUTED,
    fontWeight: "700",
  },
  aiScoreValue: {
    fontSize: 20,
    fontWeight: "800",
    color: BLUE_DARK,
    marginTop: 2,
  },
  aiGrid: {
    flexDirection: "row",
    marginTop: 16,
  },
  aiGridItem: {
    flex: 1,
    backgroundColor: "#f8fbff",
    padding: 12,
    borderRadius: 16,
  },
  aiGridItemLeft: {
    marginRight: 12,
  },
  aiGridLabel: {
    color: TEXT_MUTED,
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 6,
  },
  aiGridValue: {
    color: "#0f172a",
    fontWeight: "800",
    fontSize: 15,
  },
  chartHeader: {
    paddingHorizontal: 20,
    marginTop: 22,
  },
  chartTitle: {
    fontWeight: "800",
    fontSize: 18,
    color: "#0f172a",
  },
  chartCard: {
    marginTop: 15,
    marginHorizontal: 20,
    backgroundColor: SURFACE,
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 8,
    elevation: 4,
  },
  chart: {
    borderRadius: 24,
    marginLeft: -8,
    marginRight: 0,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 30,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    marginTop: 10,
    fontWeight: "800",
    color: "#0f172a",
  },
  emptyText: {
    marginTop: 6,
    color: TEXT_MUTED,
    textAlign: "center",
    fontSize: 13,
  },
  alertCard: {
    flexDirection: "row",
    backgroundColor: "#fff7ed",
    marginHorizontal: 20,
    marginTop: 18,
    padding: 16,
    borderRadius: 18,
    alignItems: "center",
    marginBottom: 24,
  },
  alertIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#ffedd5",
    alignItems: "center",
    justifyContent: "center",
  },
  alertContent: {
    marginLeft: 12,
    flex: 1,
  },
  alertText: {
    fontSize: 14,
    marginBottom: 5,
    color: "#7c2d12",
    fontWeight: "700",
  },
  alertButton: {
    color: "#f97316",
    fontWeight: "800",
    fontSize: 12,
    letterSpacing: 0.3,
  },
});
