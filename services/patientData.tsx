export interface PatientData {
  id: string;
  heartRate: number;
  spo2: number;
  bloodPressure: string;
  date: string;
}

export const patientHistory: PatientData[] = [
  {
    id: "1",
    heartRate: 78,
    spo2: 97,
    bloodPressure: "120/80",
    date: "2026-03-28 10:00",
  },
  {
    id: "2",
    heartRate: 80,
    spo2: 96,
    bloodPressure: "118/79",
    date: "2026-03-28 12:00",
  },
  {
    id: "3",
    heartRate: 75,
    spo2: 98,
    bloodPressure: "119/81",
    date: "2026-03-28 14:00",
  },
];
