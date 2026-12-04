import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchAdminUsers } from "@/lib/admin-queries";
import { Btn, TextInput } from "@/components/admin/ui";
import { X } from "lucide-react";

export function RaffleWinnerPicker({ value, onChange, label }: {
  value: string;
  onChange: (nick: string) => void;
  label: string;
}) {
  const id = useId();
  const [query, setQuery] = useState(value);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  useEffect(() => { setQuery(value); }, [value]);
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(query.trim()); setActive(0); }, 250);
    return () => clearTimeout(timer);
  }, [query]);
  const results = useQuery({
    queryKey: ["admin", "raffle-winner-search", search],
    queryFn: () => fetchAdminUsers({ q: search, pageSize: 30, sort: "nick", dir: "asc" }),
    enabled: open && search.length > 0,
  });
  const matches = (results.data?.items ?? []).filter((user) =>
    user.nick.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const ready = search === query.trim();
  const choose = (nick: string) => { onChange(nick); setQuery(nick); setOpen(false); };
  return (
    <div className="min-w-0" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) { setOpen(false); setQuery(value); }
    }}>
      <label htmlFor={id} className="mb-1 block text-xs text-muted-foreground">{label}</label>
      <div className="flex items-center gap-1">
        <TextInput
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open && query.trim().length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={open && ready && matches[active] ? `${id}-${active}` : undefined}
          autoComplete="off"
          placeholder="Поиск по нику"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onKeyDown={(event) => {
            if (event.key === "Escape") { setOpen(false); setQuery(value); }
            if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive((n) => Math.min(n + 1, matches.length - 1)); }
            if (event.key === "ArrowUp") { event.preventDefault(); setActive((n) => Math.max(n - 1, 0)); }
            if (event.key === "Enter") {
              event.preventDefault();
              const match = matches[active];
              if (open && ready && match) choose(match.nick);
            }
          }}
        />
        {value && <Btn variant="ghost" type="button" aria-label={`Очистить ${label}`} onClick={() => choose("")}><X className="h-4 w-4" /></Btn>}
      </div>
      {open && query.trim() && (
        <div id={`${id}-list`} role="listbox" aria-label={label} className="mt-1 max-h-48 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground">
          {(!ready || results.isFetching) && <div className="px-2 py-2 text-xs text-muted-foreground">Поиск…</div>}
          {ready && results.isError && <div role="alert" className="px-2 py-2 text-xs text-destructive">Не удалось загрузить пользователей</div>}
          {ready && !results.isFetching && !results.isError && matches.length === 0 && <div className="px-2 py-2 text-xs text-muted-foreground">Пользователи не найдены</div>}
          {ready && !results.isFetching && matches.map((user, index) => (
            <Btn key={user.id} id={`${id}-${index}`} type="button" role="option" aria-selected={active === index} variant="ghost"
              className="w-full justify-start overflow-hidden" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(user.nick)}>
              <span className="truncate">{user.nick}</span>
            </Btn>
          ))}
        </div>
      )}
    </div>
  );
}