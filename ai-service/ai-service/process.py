import pandas as pd
from pathlib import Path

# Column names from UCI Heart Disease dataset
COLUMNS = [
    "age", "sex", "cp", "trestbps", "chol",
    "fbs", "restecg", "thalach", "exang",
    "oldpeak", "slope", "ca", "thal", "target"
]

DATA_DIR = Path("data")

FILES = [
    "processed.cleveland.data",
    "processed.hungarian.data",
    "processed.switzerland.data",
    "processed.va.data",
]


def load_one(file_path: Path) -> pd.DataFrame:
    print(f"Loading: {file_path.name}")

    df = pd.read_csv(
        file_path,
        header=None,
        names=COLUMNS,
        na_values="?"
    )

    # convert all to numeric
    df = df.apply(pd.to_numeric, errors="coerce")

    # drop rows with missing values
    before = len(df)
    df = df.dropna()
    after = len(df)

    print(f"  rows: {before} → {after}")
    return df


def main():
    dfs = []

    for fname in FILES:
        path = DATA_DIR / fname
        if not path.exists():
            print(f"WARNING: {fname} not found")
            continue
        dfs.append(load_one(path))

    # merge all datasets
    full_df = pd.concat(dfs, ignore_index=True)

    print("\n=== FINAL DATASET ===")
    print("Total samples:", full_df.shape[0])
    print("Total features:", full_df.shape[1] - 1)
    print(full_df.head())

    # save outputs
    full_df.to_csv(DATA_DIR / "heart_uci_merged.csv", index=False)

    for i, df in enumerate(dfs):
        out = DATA_DIR / f"heart_part_{i+1}.csv"
        df.to_csv(out, index=False)

    print("\nSaved:")
    print(" - data/heart_uci_merged.csv")
    print(" - data/heart_part_1.csv ... heart_part_4.csv")


if __name__ == "__main__":
    main()
