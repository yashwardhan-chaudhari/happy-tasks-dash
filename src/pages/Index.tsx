import { useState, useMemo } from "react";
import { CheckCircle2 } from "lucide-react";
import TaskInput from "@/components/TaskInput";
import TaskItem, { type Task } from "@/components/TaskItem";
import FilterBar, { type Filter } from "@/components/FilterBar";

const Index = () => {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<Filter>("all");

  const addTask = (text: string) => {
    setTasks((prev) => [
      { id: crypto.randomUUID(), text, completed: false },
      ...prev,
    ]);
  };

  const toggleTask = (id: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t))
    );
  };

  const deleteTask = (id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id));
  };

  const counts = useMemo(
    () => ({
      all: tasks.length,
      active: tasks.filter((t) => !t.completed).length,
      completed: tasks.filter((t) => t.completed).length,
    }),
    [tasks]
  );

  const filtered = useMemo(() => {
    if (filter === "active") return tasks.filter((t) => !t.completed);
    if (filter === "completed") return tasks.filter((t) => t.completed);
    return tasks;
  }, [tasks, filter]);

  return (
    <div className="flex min-h-screen items-start justify-center px-4 py-16">
      <div className="w-full max-w-lg space-y-6">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <CheckCircle2 size={22} className="text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Tasks</h1>
            <p className="text-xs text-muted-foreground">
              {counts.active} remaining · {counts.completed} done
            </p>
          </div>
        </div>

        {/* Input */}
        <TaskInput onAdd={addTask} />

        {/* Filter */}
        <FilterBar current={filter} onChange={setFilter} counts={counts} />

        {/* Task List */}
        <div className="space-y-2">
          {filtered.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              onToggle={toggleTask}
              onDelete={deleteTask}
            />
          ))}
          {filtered.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-foreground">
              {filter === "all"
                ? "No tasks yet. Add one above!"
                : `No ${filter} tasks.`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Index;
