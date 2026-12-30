export function FilterChips({
  groups,
  group,
  onGroupChange,
  onlyFresh,
  onOnlyFreshChange,
  freshCount,
  total,
}: {
  groups: string[];
  group: string | null;
  onGroupChange: (group: string | null) => void;
  onlyFresh: boolean;
  onOnlyFreshChange: (onlyFresh: boolean) => void;
  freshCount: number;
  total: number;
}) {
  return (
    <div className="no-scrollbar flex min-w-0 flex-1 gap-2 overflow-x-auto">
      <Chip
        isActive={!group && !onlyFresh}
        onClick={() => {
          onGroupChange(null);
          onOnlyFreshChange(false);
        }}
      >
        All {total}
      </Chip>
      <Chip isActive={onlyFresh} onClick={() => onOnlyFreshChange(!onlyFresh)}>
        Not shown yet {freshCount}
      </Chip>
      {groups.map((name) => (
        <Chip
          key={name}
          isActive={group === name}
          onClick={() => onGroupChange(group === name ? null : name)}
        >
          {name}
        </Chip>
      ))}
    </div>
  );
}

function Chip({
  isActive,
  ...props
}: { isActive: boolean } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={isActive}
      className="h-11 shrink-0 rounded-full bg-secondary px-4 text-[15px] font-medium whitespace-nowrap text-muted-foreground tabular-nums aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      {...props}
    />
  );
}
