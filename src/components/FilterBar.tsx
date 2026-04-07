import { cn } from "@/lib/utils";

export type Filter = "all" | "active" | "completed";

interface FilterBarProps {
  current: Filter;
  onChange: (f: Filter) => void;
  counts: { all: number; active: number; completed: number };
}

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
];

const FilterBar = ({ current, onChange, counts }: FilterBarProps) => (
  <div className="flex gap-1 rounded-lg bg-muted p-1">
    {filters.map((f) => (
      <button
        key={f.value}
        onClick={() => onChange(f.value)}
        className={cn(
          "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-all",
          current === f.value
            ? "bg-card text-foreground shadow-sm"
            : "text-muted-foreground hover:text-foreground"
        )}
      >
        {f.label}
        <span className="text-[10px] tabular-nums text-muted-foreground">
          {counts[f.value]}
        </span>
      </button>
    ))}
  </div>
);

export default FilterBar;
