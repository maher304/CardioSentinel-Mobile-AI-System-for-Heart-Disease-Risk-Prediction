import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import {
  Dimensions,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LineChart } from "react-native-chart-kit";
import API from "../../services/api";

const screenWidth = Dimensions.get("window").width;
const BLUE = "#2563eb";
const BLUE_DARK = "#1e40af";
const SURFACE = "#ffffff";
const TEXT_MUTED = "#64748b";

const FILTER_TO_LIMIT = {
  Day: 24,
  Week: 7,
  Month: 30,
  Year: 90,
};

const formatClock = (value) =>
  new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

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

export default function HistoryScreen() {
  const [data, setData] = useState([]);
  const [filter, setFilter] = useState("Day");
  const [aiResult, setAiResult] = useState(null);

  useEffect(() => {
    fetchHistory();
    loadAIResult();
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await API.get("/patient/my-data", {
        headers: {
          Authorization: "TOKEN_HERE",
        },
      });

      setData(res.data);
    } catch (error) {
      console.log(error);
    }
  };

  const loadAIResult = async () => {
    try {
      const stored = await AsyncStorage.getItem("ai_result");

      if (stored) {
        setAiResult(JSON.parse(stored));
      }
    } catch (error) {
      console.log("AI LOAD ERROR:", error);
    }
  };

  const filteredData = (() => {
    const limit = FILTER_TO_LIMIT[filter] ?? data.length;

    return [...data].slice(-limit);
  })();

  const heartRates = filteredData.map((d) => d.heartRate);

  const avgHeartRate =
    heartRates.length > 0
      ? Math.round(heartRates.reduce((a, b) => a + b, 0) / heartRates.length)
      : "--";

  const lastUpdated =
    filteredData.length > 0
      ? formatClock(filteredData[filteredData.length - 1].timestamp)
      : "--";

  const chartData = {
    labels: filteredData.map((d) => {
      const date = new Date(d.timestamp);
      return filter === "Day"
        ? formatClock(date)
        : `${date.getDate()}/${date.getMonth() + 1}`;
    }),

    datasets: [
      {
        data: filteredData.map((d) => d.heartRate),
      },
    ],
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.heroBackground}>
        <View style={styles.heroBlobTop} />
        <View style={styles.heroBlobBottom} />
      </View>

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Ionicons name="chevron-back" size={24} color="#0f172a" />
          <View style={{ marginLeft: 12 }}>
            <Text style={styles.eyebrow}>HEALTH HISTORY</Text>
            <Text style={styles.headerTitle}>History</Text>
          </View>
        </View>

        <View style={styles.headerAction}>
          <Ionicons name="ellipsis-horizontal" size={22} color="#0f172a" />
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.summaryCard}>
          <View style={styles.summaryTopRow}>
            <View>
              <Text style={styles.summaryTitle}>Heart rate overview</Text>
              <Text style={styles.summaryText}>
                Trend and AI diagnosis for the selected period
              </Text>
            </View>

            <View style={styles.liveBadge}>
              <View style={styles.liveDot} />
              <Text style={styles.liveText}>Live</Text>
            </View>
          </View>

          <View style={styles.summaryStats}>
            <View style={styles.summaryStat}>
              <Text style={styles.summaryStatValue}>{avgHeartRate}</Text>
              <Text style={styles.summaryStatLabel}>Avg BPM</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryStat}>
              <Text style={styles.summaryStatValue}>{filteredData.length}</Text>
              <Text style={styles.summaryStatLabel}>Records</Text>
            </View>
            <View style={styles.summaryDivider} />
            <View style={styles.summaryStat}>
              <Text style={styles.summaryStatValue}>{lastUpdated}</Text>
              <Text style={styles.summaryStatLabel}>Last update</Text>
            </View>
          </View>
        </View>

        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.sectionKicker}>TREND</Text>
            <Text style={styles.sectionTitle}>Heart Rate</Text>
          </View>

          <View style={styles.timeFilter}>
            {["Day", "Week", "Month", "Year"].map((t) => (
              <Pressable
                key={t}
                onPress={() => setFilter(t)}
                style={[styles.filterBtn, filter === t && styles.activeFilter]}
              >
                <Text
                  style={[
                    styles.filterText,
                    filter === t && styles.activeFilterText,
                  ]}
                >
                  {t}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={styles.chartContainer}>
          {filteredData.length > 0 ? (
            <LineChart
              data={chartData}
              width={screenWidth - 40}
              height={210}
              chartConfig={chartConfig}
              bezier
              withDots={false}
              withInnerLines
              style={styles.chartStyle}
            />
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="analytics-outline" size={24} color={BLUE} />
              <Text style={styles.emptyTitle}>No history yet</Text>
              <Text style={styles.emptyText}>
                Once measurements are available, the chart will appear here.
              </Text>
            </View>
          )}
        </View>

        {aiResult && (
          <View style={styles.aiCard}>
            <View style={styles.aiHeader}>
              <View>
                <Text style={styles.sectionKicker}>AI DIAGNOSIS</Text>
                <Text style={styles.aiTitle}>Prediction snapshot</Text>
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

            <View style={styles.aiMainRow}>
              <View style={styles.aiMainBlock}>
                <Text style={styles.aiLabel}>Prediction</Text>
                <Text style={styles.aiValue}>
                  {aiResult.prediction_label || "--"}
                </Text>
              </View>

              <View style={styles.aiScoreBlock}>
                <Text style={styles.aiLabel}>Risk score</Text>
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

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitleSmall}>Latest Measurements</Text>
          <Text style={styles.viewAll}>View All</Text>
        </View>

        {filteredData
          .slice(-3)
          .reverse()
          .map((item, index) => (
            <MeasurementCard
              key={`${item.timestamp}-${index}`}
              title="Heart Rate"
              value={item.heartRate}
              unit="BPM"
              time={formatClock(item.timestamp)}
              subValue="Normal"
              icon="heart-outline"
              color="#ef4444"
            />
          ))}

        <View style={styles.insightCard}>
          <Text style={styles.insightTitle}>Health Insight</Text>

          <Text style={styles.insightText}>
            Your average heart rate for this period is {avgHeartRate} BPM. Keep
            monitoring regularly and review the AI result when it changes.
          </Text>

          <Pressable style={styles.insightBtn}>
            <Text style={styles.insightBtnText}>Read More</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const MeasurementCard = ({
  title,
  value,
  unit,
  time,
  subValue,
  icon,
  color,
}) => (
  <View style={styles.mCard}>
    <View style={[styles.mIconBox, { backgroundColor: color + "10" }]}>
      <Ionicons name={icon} size={22} color={color} />
    </View>

    <View style={styles.mContent}>
      <View style={styles.mRow}>
        <Text style={styles.mTitle}>{title}</Text>

        <Text style={styles.mTime}>{time}</Text>
      </View>

      <View style={styles.mRow}>
        <Text style={styles.mValue}>
          {value} <Text style={styles.unitText}>{unit}</Text>
        </Text>

        <Text style={styles.mSubValue}>{subValue}</Text>
      </View>
    </View>
  </View>
);

const chartConfig = {
  backgroundGradientFrom: SURFACE,
  backgroundGradientTo: SURFACE,
  color: () => BLUE,
  labelColor: () => TEXT_MUTED,
  strokeWidth: 3,
  propsForBackgroundLines: {
    strokeDasharray: "5",
    stroke: "#dbeafe",
  },
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#eff6ff" },

  heroBackground: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: 260,
    backgroundColor: "#eff6ff",
  },
  heroBlobTop: {
    position: "absolute",
    top: -90,
    right: -80,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "#bfdbfe",
    opacity: 0.55,
  },
  heroBlobBottom: {
    position: "absolute",
    top: 120,
    left: -100,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#dbeafe",
    opacity: 0.9,
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 18,
    alignItems: "center",
  },

  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },

  headerAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },

  eyebrow: {
    color: BLUE,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 4,
  },

  headerTitle: { fontSize: 28, fontWeight: "800", color: "#0f172a" },

  scrollContent: { paddingHorizontal: 20, paddingBottom: 28 },

  chartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 18,
    marginBottom: 14,
  },

  sectionKicker: {
    color: BLUE,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 4,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },

  summaryCard: {
    marginTop: 16,
    padding: 18,
    borderRadius: 24,
    backgroundColor: BLUE_DARK,
    elevation: 4,
  },

  summaryTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 18,
  },

  summaryTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "800",
  },

  summaryText: {
    color: "#dbeafe",
    marginTop: 6,
    fontSize: 13,
    maxWidth: 220,
  },

  liveBadge: {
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

  liveText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },

  summaryStats: {
    flexDirection: "row",
    alignItems: "center",
  },

  summaryStat: {
    flex: 1,
  },

  summaryDivider: {
    width: 1,
    height: 38,
    backgroundColor: "rgba(255,255,255,0.16)",
    marginHorizontal: 12,
  },

  summaryStatValue: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
  },

  summaryStatLabel: {
    color: "#bfdbfe",
    marginTop: 4,
    fontSize: 11,
    fontWeight: "600",
  },

  timeFilter: {
    flexDirection: "row",
    backgroundColor: "#e2e8f0",
    borderRadius: 16,
    padding: 4,
  },

  filterBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },

  activeFilter: {
    backgroundColor: "#fff",
    elevation: 2,
  },

  filterText: {
    fontSize: 12,
    color: TEXT_MUTED,
    fontWeight: "600",
  },

  activeFilterText: {
    color: BLUE,
    fontWeight: "800",
  },

  chartContainer: {
    alignItems: "center",
    marginBottom: 16,
  },

  chartStyle: {
    borderRadius: 24,
    paddingRight: 20,
    backgroundColor: SURFACE,
  },

  emptyState: {
    width: screenWidth - 40,
    backgroundColor: SURFACE,
    borderRadius: 24,
    paddingVertical: 34,
    paddingHorizontal: 18,
    alignItems: "center",
    elevation: 3,
  },

  emptyTitle: {
    marginTop: 10,
    color: "#0f172a",
    fontWeight: "800",
    fontSize: 15,
  },

  emptyText: {
    marginTop: 6,
    color: TEXT_MUTED,
    textAlign: "center",
    fontSize: 13,
    lineHeight: 19,
  },

  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 22,
    flexWrap: "wrap",
    rowGap: 10,
  },

  statItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: SURFACE,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    flexGrow: 1,
    marginRight: 8,
  },

  statLabel: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginLeft: 4,
    fontWeight: "600",
  },

  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
    alignItems: "center",
  },

  sectionTitleSmall: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },

  viewAll: {
    color: BLUE,
    fontSize: 14,
    fontWeight: "700",
  },

  mCard: {
    flexDirection: "row",
    padding: 15,
    backgroundColor: SURFACE,
    borderRadius: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#dbeafe",
    elevation: 2,
  },

  mIconBox: {
    width: 45,
    height: 45,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 15,
  },

  mContent: { flex: 1 },

  mRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginBottom: 4,
  },

  mTitle: { color: TEXT_MUTED, fontSize: 14, fontWeight: "600" },

  mTime: { color: "#94a3b8", fontSize: 11, fontWeight: "600" },

  mValue: {
    fontSize: 20,
    fontWeight: "800",
    color: "#1e293b",
  },

  unitText: {
    fontSize: 10,
    color: "#94a3b8",
    fontWeight: "600",
  },

  mSubValue: {
    fontSize: 11,
    color: BLUE,
    fontWeight: "700",
  },

  insightCard: {
    backgroundColor: BLUE,
    borderRadius: 24,
    padding: 20,
    marginTop: 10,
    marginBottom: 8,
  },

  insightTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 8,
  },

  insightText: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 15,
  },

  insightBtn: {
    backgroundColor: "#fff",
    alignSelf: "flex-start",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },

  insightBtnText: {
    color: BLUE,
    fontWeight: "800",
  },

  aiCard: {
    backgroundColor: SURFACE,
    borderRadius: 24,
    padding: 18,
    marginBottom: 18,
    marginTop: 2,
    borderWidth: 1,
    borderColor: "#dbeafe",
    elevation: 3,
  },

  aiHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 16,
  },

  aiTitle: {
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

  aiMainRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  aiMainBlock: {
    flex: 1,
  },

  aiLabel: {
    fontSize: 12,
    color: TEXT_MUTED,
    marginBottom: 4,
    fontWeight: "600",
  },

  aiValue: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0f172a",
  },

  aiScoreBlock: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    alignItems: "center",
    minWidth: 92,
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
});
