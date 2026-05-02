import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

export default function AlertsScreen() {
  const [activeTab, setActiveTab] = useState("All");

  const [alerts, setAlerts] = useState([
    {
      id: "1",
      type: "High Heart Rate",
      description:
        "Your heart rate reached 145 BPM while resting. Please take a moment to sit and breathe.",
      time: "2 mins ago",
      priority: "HIGH PRIORITY",
      icon: "heart-outline",
      iconColor: "#ef4444",
      dotColor: "#ef4444",
      unread: true,
    },
    {
      id: "2",
      type: "Low SpO2",
      description:
        "Blood oxygen levels dropped to 92%. Ensure your sensor is positioned correctly.",
      time: "45 mins ago",
      priority: "MEDIUM PRIORITY",
      icon: "water-outline",
      iconColor: "#f59e0b",
      dotColor: "#f59e0b",
      unread: true,
    },
    {
      id: "3",
      type: "Blood Pressure Alert",
      description:
        "Latest reading: 145/95 mmHg. This is higher than your average of 120/80.",
      time: "3 hours ago",
      priority: "LOW PRIORITY",
      icon: "pulse-outline",
      iconColor: "#64748b",
      unread: false,
    },
  ]);

  // Nombre d'alertes non lues
  const unreadCount = alerts.filter((a) => a.unread).length;

  // Marquer toutes les alertes comme lues
  const markAllRead = () => {
    const updatedAlerts = alerts.map((a) => ({ ...a, unread: false }));
    setAlerts(updatedAlerts);
  };

  // Filtrer les alertes
  const filteredAlerts =
    activeTab === "Unread" ? alerts.filter((a) => a.unread) : alerts;

  const renderAlertItem = ({ item }) => (
    <Pressable style={[styles.alertCard, !item.unread && styles.readAlpha]}>
      <View style={styles.cardHeader}>
        <View
          style={[styles.iconBox, { backgroundColor: item.iconColor + "15" }]}
        >
          <Ionicons name={item.icon} size={22} color={item.iconColor} />
        </View>

        <View style={styles.contentBox}>
          <View style={styles.titleRow}>
            <View style={styles.titleContainer}>
              <Text style={styles.alertType}>{item.type}</Text>
              {item.unread && (
                <View
                  style={[styles.dot, { backgroundColor: item.iconColor }]}
                />
              )}
            </View>
            <Text style={styles.timeText}>{item.time}</Text>
          </View>

          <Text style={styles.description} numberOfLines={2}>
            {item.description}
          </Text>

          <View style={styles.footerRow}>
            <View
              style={[
                styles.priorityBadge,
                {
                  backgroundColor:
                    item.priority === "HIGH PRIORITY"
                      ? "#fee2e2"
                      : item.priority === "MEDIUM PRIORITY"
                        ? "#fef3c7"
                        : "#f1f5f9",
                },
              ]}
            >
              <Text
                style={[
                  styles.priorityText,
                  {
                    color:
                      item.priority === "HIGH PRIORITY"
                        ? "#ef4444"
                        : item.priority === "MEDIUM PRIORITY"
                          ? "#f59e0b"
                          : "#64748b",
                  },
                ]}
              >
                {item.priority}
              </Text>
            </View>

            <Ionicons name="chevron-forward" size={16} color="#cbd5e1" />
          </View>
        </View>
      </View>
    </Pressable>
  );

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.bellIcon}>
            <Ionicons name="notifications" size={20} color="white" />
          </View>
          <Text style={styles.headerTitle}>Alerts</Text>
        </View>

        <Pressable style={styles.markReadBtn} onPress={markAllRead}>
          <Ionicons name="checkmark-circle-outline" size={18} color="#3b82f6" />
          <Text style={styles.markReadText}> Mark all read</Text>
        </Pressable>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <View style={styles.tabWrapper}>
          <Pressable
            style={[styles.tab, activeTab === "All" && styles.activeTab]}
            onPress={() => setActiveTab("All")}
          >
            <Text
              style={[
                styles.tabText,
                activeTab === "All" && styles.activeTabText,
              ]}
            >
              All
            </Text>
          </Pressable>

          <Pressable
            style={[styles.tab, activeTab === "Unread" && styles.activeTab]}
            onPress={() => setActiveTab("Unread")}
          >
            <View style={styles.unreadTabContent}>
              <Text
                style={[
                  styles.tabText,
                  activeTab === "Unread" && styles.activeTabText,
                ]}
              >
                Unread
              </Text>

              {unreadCount > 0 && (
                <View style={styles.badgeCount}>
                  <Text style={styles.badgeText}>{unreadCount}</Text>
                </View>
              )}
            </View>
          </Pressable>
        </View>
      </View>

      {/* List */}
      <FlatList
        data={filteredAlerts}
        renderItem={renderAlertItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listPadding}
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#fcfcfc",
  },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 20,
    alignItems: "center",
  },

  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
  },

  bellIcon: {
    backgroundColor: "#2563eb",
    padding: 8,
    borderRadius: 12,
    marginRight: 12,
  },

  headerTitle: {
    fontSize: 24,
    fontWeight: "bold",
    color: "#1e293b",
  },

  markReadBtn: {
    flexDirection: "row",
    alignItems: "center",
  },

  markReadText: {
    color: "#3b82f6",
    fontSize: 14,
    fontWeight: "600",
  },

  tabContainer: {
    paddingHorizontal: 20,
    marginBottom: 20,
  },

  tabWrapper: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderRadius: 12,
    padding: 4,
  },

  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 10,
  },

  activeTab: {
    backgroundColor: "white",
    elevation: 2,
  },

  tabText: {
    color: "#64748b",
    fontWeight: "600",
  },

  activeTabText: {
    color: "#3b82f6",
  },

  unreadTabContent: {
    flexDirection: "row",
    alignItems: "center",
  },

  badgeCount: {
    backgroundColor: "#ef4444",
    borderRadius: 10,
    paddingHorizontal: 6,
    marginLeft: 5,
  },

  badgeText: {
    color: "white",
    fontSize: 10,
    fontWeight: "bold",
  },

  listPadding: {
    paddingHorizontal: 20,
    paddingBottom: 100,
  },

  alertCard: {
    backgroundColor: "white",
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#f1f5f9",
    elevation: 2,
  },

  readAlpha: {
    opacity: 0.6,
  },

  cardHeader: {
    flexDirection: "row",
  },

  iconBox: {
    width: 45,
    height: 45,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 12,
  },

  contentBox: {
    flex: 1,
  },

  titleRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },

  titleContainer: {
    flexDirection: "row",
    alignItems: "center",
  },

  alertType: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
  },

  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginLeft: 6,
  },

  timeText: {
    fontSize: 11,
    color: "#94a3b8",
  },

  description: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 18,
    marginBottom: 12,
  },

  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  priorityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },

  priorityText: {
    fontSize: 10,
    fontWeight: "800",
  },
});
