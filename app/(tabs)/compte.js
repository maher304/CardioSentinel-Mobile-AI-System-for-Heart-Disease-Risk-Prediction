import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

const BLUE = "#2563eb";
const BLUE_DARK = "#1e40af";
const SURFACE = "#ffffff";
const TEXT_MUTED = "#64748b";

const fallbackUser = {
  firstName: "Maher",
  lastName: "Ben Ammar",
  email: "maher@example.com",
  phone: "+216 20 169 749",
  joined: "Janvier 2025",
};

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState(fallbackUser);

  useEffect(() => {
    loadUser();
  }, []);

  const loadUser = async () => {
    try {
      const stored = await AsyncStorage.getItem("user");

      if (stored) {
        const parsed = JSON.parse(stored);

        setUser({
          firstName: parsed.firstName || parsed.name?.split(" ")?.[0] || "User",
          lastName:
            parsed.lastName ||
            parsed.name?.split(" ")?.slice(1).join(" ") ||
            "",
          email: parsed.email || fallbackUser.email,
          phone: parsed.phone || fallbackUser.phone,
          joined: parsed.joined || fallbackUser.joined,
          role: parsed.role || "Patient",
        });
      }
    } catch (error) {
      console.log("USER LOAD ERROR:", error.message);
    }
  };

  const fullName = `${user.firstName || ""} ${user.lastName || ""}`.trim();

  const stats = [
    {
      label: "Status",
      value: user.role || "Patient",
      icon: "shield-checkmark-outline",
    },
    { label: "Member since", value: user.joined, icon: "calendar-outline" },
    { label: "Support", value: "24/7", icon: "chatbubble-ellipses-outline" },
  ];

  const actions = [
    { label: "Edit profile", icon: "create-outline", color: BLUE },
    { label: "Health preferences", icon: "fitness-outline", color: "#10b981" },
    { label: "Notifications", icon: "notifications-outline", color: "#f59e0b" },
    {
      label: "Privacy settings",
      icon: "lock-closed-outline",
      color: "#8b5cf6",
    },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.heroBackground}>
        <View style={styles.heroBlobTop} />
        <View style={styles.heroBlobBottom} />
      </View>

      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color="#0f172a" />
        </Pressable>

        <Text style={styles.headerTitle}>Profile</Text>

        <Pressable style={styles.iconButton}>
          <Ionicons name="ellipsis-horizontal" size={22} color="#0f172a" />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatarRing}>
            <View style={styles.avatar}>
              <Ionicons name="person" size={46} color="#fff" />
            </View>
            <View style={styles.onlineDot} />
          </View>

          <Text style={styles.name}>{fullName || "User"}</Text>
          <Text style={styles.email}>{user.email}</Text>

          <View style={styles.tagRow}>
            <View style={styles.tag}>
              <View style={styles.tagDot} />
              <Text style={styles.tagText}>Connected</Text>
            </View>
            <View style={styles.tag}>
              <Ionicons name="checkmark-circle" size={14} color="#22c55e" />
              <Text style={styles.tagText}>Verified</Text>
            </View>
          </View>
        </View>

        <View style={styles.statsRow}>
          {stats.map((item) => (
            <View key={item.label} style={styles.statCard}>
              <View style={styles.statIconWrap}>
                <Ionicons name={item.icon} size={18} color={BLUE} />
              </View>
              <Text style={styles.statLabel}>{item.label}</Text>
              <Text style={styles.statValue}>{item.value}</Text>
            </View>
          ))}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionKicker}>ACCOUNT</Text>
          <Text style={styles.sectionTitle}>Personal details</Text>
        </View>

        <View style={styles.infoCard}>
          <InfoRow icon="mail-outline" title="Email" value={user.email} />
          <InfoRow icon="call-outline" title="Phone" value={user.phone} />
          <InfoRow
            icon="calendar-outline"
            title="Member since"
            value={user.joined}
            isLast
          />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionKicker}>SHORTCUTS</Text>
          <Text style={styles.sectionTitle}>Quick actions</Text>
        </View>

        <View style={styles.actionsCard}>
          {actions.map((action, index) => (
            <ActionRow
              key={action.label}
              label={action.label}
              icon={action.icon}
              color={action.color}
              isLast={index === actions.length - 1}
            />
          ))}
        </View>

        <View style={styles.highlightCard}>
          <View style={styles.highlightTop}>
            <View style={styles.highlightIcon}>
              <Ionicons name="heart-outline" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.highlightTitle}>Healthy routine</Text>
              <Text style={styles.highlightText}>
                Keep your monitoring active to get more accurate AI insights.
              </Text>
            </View>
          </View>
        </View>

        <Pressable
          style={styles.logoutButton}
          onPress={() => router.replace("/login")}
        >
          <Ionicons name="log-out-outline" size={20} color="#fff" />
          <Text style={styles.logoutText}>Déconnexion</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const InfoRow = ({ icon, title, value, isLast }) => (
  <View style={[styles.infoRow, !isLast && styles.infoRowBorder]}>
    <View style={styles.infoLeft}>
      <View style={styles.infoIconWrap}>
        <Ionicons name={icon} size={18} color={BLUE} />
      </View>
      <View>
        <Text style={styles.infoTitle}>{title}</Text>
        <Text style={styles.infoValue}>{value}</Text>
      </View>
    </View>
    <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
  </View>
);

const ActionRow = ({ label, icon, color, isLast }) => (
  <Pressable style={[styles.actionRow, !isLast && styles.actionRowBorder]}>
    <View style={styles.actionLeft}>
      <View style={[styles.actionIconWrap, { backgroundColor: `${color}14` }]}>
        <Ionicons name={icon} size={18} color={color} />
      </View>
      <Text style={styles.actionLabel}>{label}</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color="#cbd5e1" />
  </Pressable>
);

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
    height: 260,
    backgroundColor: "#eff6ff",
  },
  heroBlobTop: {
    position: "absolute",
    top: -90,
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
    left: -100,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: "#dbeafe",
    opacity: 0.9,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0f172a",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
  },
  profileCard: {
    backgroundColor: BLUE_DARK,
    borderRadius: 28,
    padding: 22,
    alignItems: "center",
    elevation: 5,
  },
  avatarRing: {
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  onlineDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#22c55e",
    borderWidth: 2,
    borderColor: BLUE_DARK,
    position: "absolute",
    bottom: 8,
    right: 8,
  },
  name: {
    fontSize: 24,
    fontWeight: "800",
    color: "#fff",
    textAlign: "center",
  },
  email: {
    marginTop: 6,
    color: "#dbeafe",
    fontSize: 14,
  },
  tagRow: {
    flexDirection: "row",
    marginTop: 16,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    marginHorizontal: 5,
  },
  tagDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#34d399",
    marginRight: 6,
  },
  tagText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "700",
  },
  statsRow: {
    flexDirection: "row",
    marginTop: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: SURFACE,
    borderRadius: 20,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: "center",
    marginHorizontal: 4,
    elevation: 2,
  },
  statIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  statLabel: {
    fontSize: 11,
    color: TEXT_MUTED,
    fontWeight: "700",
  },
  statValue: {
    marginTop: 5,
    fontSize: 13,
    fontWeight: "800",
    color: "#0f172a",
    textAlign: "center",
  },
  sectionHeader: {
    marginTop: 20,
    marginBottom: 10,
  },
  sectionKicker: {
    fontSize: 11,
    color: BLUE,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#0f172a",
  },
  infoCard: {
    backgroundColor: SURFACE,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 6,
    elevation: 2,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
  },
  infoRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  infoLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    paddingRight: 10,
  },
  infoIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  infoTitle: {
    fontSize: 12,
    color: TEXT_MUTED,
    fontWeight: "600",
  },
  infoValue: {
    marginTop: 3,
    fontSize: 14,
    color: "#0f172a",
    fontWeight: "700",
  },
  actionsCard: {
    backgroundColor: SURFACE,
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 6,
    elevation: 2,
  },
  actionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
  },
  actionRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  actionLeft: {
    flexDirection: "row",
    alignItems: "center",
  },
  actionIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  actionLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#0f172a",
  },
  highlightCard: {
    marginTop: 16,
    backgroundColor: BLUE,
    borderRadius: 24,
    padding: 18,
  },
  highlightTop: {
    flexDirection: "row",
    alignItems: "center",
  },
  highlightIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  highlightTitle: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  highlightText: {
    marginTop: 5,
    color: "rgba(255,255,255,0.82)",
    fontSize: 13,
    lineHeight: 18,
  },
  logoutButton: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#dc2626",
    paddingVertical: 14,
    borderRadius: 18,
    elevation: 2,
  },
  logoutText: {
    color: "#fff",
    fontSize: 15,
    marginLeft: 8,
    fontWeight: "800",
  },
});
