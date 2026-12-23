import { useEffect, useMemo, useRef, useState } from "react";

type Mode = "reativacao" | "vencimento" | "upgrade";
type MessageChannel = "whatsapp" | "protocolo" | "formal";
type Saved = { id: string; mode: Mode; title: string; total: number; date: string; details: string };

const channels: { id: MessageChannel; label: string; badge: string; hint: string }[] = [
  {
    id: "whatsapp",
    label: "WhatsApp",
    badge: "Formatação otimizada para WhatsApp",
    hint: "Texto direto e claro com passo a passo para envio ao cliente.",
  },
  {
    id: "protocolo",
    label: "Protocolo / ERP",
    badge: "Registro resumido para Voalle / protocolo",
    hint: "Linha objetiva pronta para colar no relato do atendimento.",
  },
  {
    id: "formal",
    label: "Formal / E-mail",
    badge: "Comunicação formal detalhada",
    hint: "Explicação estruturada para e-mail ou detalhamento formal.",
  },
];

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dateFrom = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const dayDiff = (a: string, b: string) => Math.round((dateFrom(b).getTime() - dateFrom(a).getTime()) / 86400000);
const dateBR = (s: string) => (s ? dateFrom(s).toLocaleDateString("pt-BR") : "—");
const moneyNumber = (s: string) => Number(s.replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, "")) || 0;
const formatMoneyInput = (value: string) => {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  return (Number(digits) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const round5 = (n: number) => Math.round(n / 5) * 5;
// Reativação: teto de dias cobrados entre a reativação e o próximo vencimento
const MAX_FUTURE_DAYS = 30;
const safe = (n: number) => Number(n.toFixed(2));
const HISTORY_LIMIT = 60;
const HISTORY_KEY = "vitalnet-proportional-history";

// Id único: randomUUID só existe em contexto seguro (HTTPS/localhost), então há alternativa
const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

// Copia para a área de transferência. A Clipboard API exige HTTPS/localhost; em HTTP (ex.: acesso pelo IP da
// rede) ou se ela falhar, usa o método antigo com um textarea temporário e execCommand("copy").
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* segue para o método alternativo */
  }
  const previous = document.activeElement as HTMLElement | null;
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    document.body.removeChild(area);
    previous?.focus?.();
  }
}

const DEFAULTS = {
  monthly: "80,00",
  oldPlan: "100,00",
  newPlan: "160,00",
};

// Gera datas de exemplo relativas ao dia atual, preservando os intervalos do cenário original.
const addDaysISO = (date: string, days: number) => {
  const result = dateFrom(date);
  result.setDate(result.getDate() + days);
  return `${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, "0")}-${String(result.getDate()).padStart(2, "0")}`;
};
const addOneMonthISO = (date: string) => {
  const [year, month, day] = date.split("-").map(Number);
  const targetMonth = month === 12 ? 1 : month + 1;
  const targetYear = month === 12 ? year + 1 : year;
  const lastDay = new Date(targetYear, targetMonth, 0).getDate();
  return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
};
const getDefaultDates = (reference: string = today()) => {
  const due = addDaysISO(reference, -20);
  return {
    due,
    blocked: addDaysISO(reference, -13),
    nextDue: addOneMonthISO(due),
    oldDue: reference,
    newDue: addDaysISO(reference, 15),
    upgradeDue: addDaysISO(reference, 15),
  };
};

const modes: { id: Mode; label: string; short: string; badge: string; icon: JSX.Element }[] = [
  {
    id: "reativacao",
    label: "Reativação",
    short: "Regularização e retorno da conexão",
    badge: "REGULARIZAÇÃO",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
        <path d="M16 16h5v5" />
      </svg>
    ),
  },
  {
    id: "vencimento",
    label: "Troca de vencimento",
    short: "Ajuste entre duas datas de cobrança",
    badge: "ALTERAÇÃO DE DATA",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8" y1="2" x2="8" y2="6" />
        <line x1="3" y1="10" x2="21" y2="10" />
        <path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" />
      </svg>
    ),
  },
  {
    id: "upgrade",
    label: "Mudança de plano",
    short: "Upgrade ou downgrade com cálculo proporcional",
    badge: "MUDANÇA DE PLANO",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
        <polyline points="16 7 22 7 22 13" />
      </svg>
    ),
  },
];

// Lê o histórico do localStorage validando cada item: um registro incompleto ou adulterado é descartado
// em vez de derrubar a tela. Ids repetidos (versões antigas usavam Date.now()) recebem um id novo.
const MODE_IDS: Mode[] = ["reativacao", "vencimento", "upgrade"];
const loadHistory = (): Saved[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const items: Saved[] = [];
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue;
      const { id, mode, title, total, date, details } = entry as Record<string, unknown>;
      if (!MODE_IDS.includes(mode as Mode)) continue;
      if (typeof total !== "number" || !Number.isFinite(total)) continue;
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (typeof title !== "string" || typeof details !== "string") continue;
      let uid = typeof id === "string" && id ? id : newId();
      if (seen.has(uid)) uid = newId();
      seen.add(uid);
      items.push({ id: uid, mode: mode as Mode, title, total, date, details });
    }
    return items.slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
};

function Field({
  label,
  value,
  onChange,
  type = "text",
  hint,
  placeholder,
  prefix,
  currency = false,
  required = true,
  isSample = false,
  warning,
  tooltip,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: "text" | "date";
  hint?: string;
  placeholder?: string;
  prefix?: string;
  currency?: boolean;
  required?: boolean;
  isSample?: boolean;
  warning?: string;
  tooltip?: string;
}) {
  const isEmpty = required && value.trim() === "";
  const hasWarning = !isEmpty && !!warning;
  return (
    <label
      className={`field ${isEmpty ? "is-empty" : ""} ${hasWarning ? "has-warning" : ""} ${!isEmpty && !hasWarning && isSample ? "is-sample" : ""}`}
    >
      <div className="field-label-row">
        <span className="field-label-text">
          <span>{label}</span>
          {tooltip && (
            <span
              className="field-tooltip-trigger"
              tabIndex={0}
              role="img"
              aria-label={tooltip}
            >
              ?
              <span className="field-tooltip-bubble" role="tooltip">
                {tooltip}
              </span>
            </span>
          )}
        </span>
        {isEmpty ? (
          <span className="empty-badge">Campo vazio</span>
        ) : hasWarning ? (
          <span className="warn-badge">Confira</span>
        ) : (
          isSample && <span className="sample-badge">Exemplo</span>
        )}
      </div>
      <div className={`input-wrap ${prefix ? "has-prefix" : ""} ${isEmpty ? "invalid" : ""} ${hasWarning ? "warn" : ""}`}>
        {prefix && <span className="input-prefix">{prefix}</span>}
        <input
          type={currency ? "text" : type}
          inputMode={currency ? "decimal" : undefined}
          value={currency ? formatMoneyInput(value) : value}
          onChange={(e) => onChange(currency ? formatMoneyInput(e.target.value) : e.target.value)}
          placeholder={placeholder}
          aria-invalid={isEmpty}
          autoComplete={currency ? "off" : undefined}
        />
      </div>
      {isEmpty ? (
        <small className="error-text">Preencha este campo para calcular corretamente.</small>
      ) : hasWarning ? (
        <small className="warn-text">{warning}</small>
      ) : (
        hint && <small>{hint}</small>
      )}
    </label>
  );
}

function ResultLine({
  label,
  value,
  muted = false,
  highlight = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
  highlight?: boolean;
}) {
  return (
    <div className={`result-line ${muted ? "muted" : ""} ${highlight ? "highlight" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState<Mode>("reativacao");
  const [monthly, setMonthly] = useState(DEFAULTS.monthly);
  const [due, setDue] = useState(() => getDefaultDates().due);
  const [blocked, setBlocked] = useState(() => getDefaultDates().blocked);
  const [reactivation, setReactivation] = useState(() => today());
  const [nextDue, setNextDue] = useState(() => getDefaultDates().nextDue);
  const [extraDays, setExtraDays] = useState(0);
  const [oldDue, setOldDue] = useState(() => getDefaultDates().oldDue);
  const [newDue, setNewDue] = useState(() => getDefaultDates().newDue);
  const [oldPlan, setOldPlan] = useState(DEFAULTS.oldPlan);
  const [newPlan, setNewPlan] = useState(DEFAULTS.newPlan);
  const [equipmentDate, setEquipmentDate] = useState("");
  const [upgradeDue, setUpgradeDue] = useState(() => getDefaultDates().upgradeDue);
  const [sampleFlags, setSampleFlags] = useState({
    monthly: true,
    due: true,
    blocked: true,
    nextDue: true,
    oldDue: true,
    newDue: true,
    oldPlan: true,
    newPlan: true,
    upgradeDue: true,
  });
  const [channel, setChannel] = useState<MessageChannel>(() => {
    try {
      const saved = localStorage.getItem("vitalnet-proportional-channel");
      if (saved === "whatsapp" || saved === "protocolo" || saved === "formal") return saved;
    } catch {
      /* ignora falha de storage */
    }
    return "whatsapp";
  });
  const [copied, setCopied] = useState(false);
  const [copiedProtocol, setCopiedProtocol] = useState(false);
  const [history, setHistory] = useState<Saved[]>(loadHistory);
  const [showHistory, setShowHistory] = useState(false);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [toast, setToast] = useState("");

  // Aviso de acesso (opcional): no máximo uma vez por sessão. A sessão é marcada ANTES do envio e a
  // requisição é "no-cors" (não lemos a resposta), então um endpoint sem CORS não causa reenvios.
  useEffect(() => {
    const url = import.meta.env.VITE_ACCESS_NOTIFY_URL;
    if (!url || !/^https?:\/\//i.test(url)) return;
    try {
      if (sessionStorage.getItem("vitalnet-notified")) return;
      sessionStorage.setItem("vitalnet-notified", "1");
    } catch {
      /* sessionStorage indisponível: envia mesmo assim */
    }
    fetch(url, { method: "POST", mode: "no-cors", keepalive: true }).catch(() => {});
  }, []);

  // "Hoje" não fica preso ao momento em que a página abriu: confere ao voltar para a aba e a cada minuto
  const [currentDay, setCurrentDay] = useState(() => today());
  const prevDayRef = useRef(currentDay);
  useEffect(() => {
    const check = () => {
      const t = today();
      setCurrentDay((prev) => (prev === t ? prev : t));
    };
    const timer = window.setInterval(check, 60000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  // Quando o dia vira: a data da reativação (se ainda era "hoje") e as datas de exemplo não editadas acompanham
  useEffect(() => {
    const prev = prevDayRef.current;
    if (prev === currentDay) return;
    prevDayRef.current = currentDay;
    const d = getDefaultDates(currentDay);
    let changed = false;
    if (reactivation === prev) {
      setReactivation(currentDay);
      changed = true;
    }
    if (sampleFlags.due) { setDue(d.due); changed = true; }
    if (sampleFlags.blocked) { setBlocked(d.blocked); changed = true; }
    if (sampleFlags.nextDue) { setNextDue(d.nextDue); changed = true; }
    if (sampleFlags.oldDue) { setOldDue(d.oldDue); changed = true; }
    if (sampleFlags.newDue) { setNewDue(d.newDue); changed = true; }
    if (sampleFlags.upgradeDue) { setUpgradeDue(d.upgradeDue); changed = true; }
    if (changed) setToast("O dia virou: a data da reativação e as datas de exemplo foram atualizadas para hoje.");
  }, [currentDay]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch {
      /* armazenamento indisponível (ex.: aba privada): segue sem persistir */
    }
  }, [history]);

  useEffect(() => {
    try {
      localStorage.setItem("vitalnet-proportional-channel", channel);
    } catch {
      /* armazenamento indisponível: segue sem persistir */
    }
  }, [channel]);

  useEffect(() => {
    if (!showHowItWorks && !showHistory) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setShowHowItWorks(false);
      setShowHistory(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showHowItWorks, showHistory]);

  // Ao abrir a gaveta do histórico, leva o foco para o botão de fechar e dispensa avisos pendentes
  const drawerCloseRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!showHistory) return;
    drawerCloseRef.current?.focus();
    setToast("");
  }, [showHistory]);

  // Avisos somem sozinhos após alguns segundos
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const m = moneyNumber(monthly),
    oldM = moneyNumber(oldPlan),
    newM = moneyNumber(newPlan);

  const markEdited = (key: keyof typeof sampleFlags) => {
    setSampleFlags((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
  };

  const hasSampleValues = useMemo(() => {
    if (mode === "reativacao") {
      return Boolean(sampleFlags.monthly || sampleFlags.due || sampleFlags.blocked || sampleFlags.nextDue);
    }
    if (mode === "vencimento") {
      return Boolean(sampleFlags.monthly || sampleFlags.oldDue || sampleFlags.newDue);
    }
    return Boolean(sampleFlags.oldPlan || sampleFlags.newPlan || sampleFlags.upgradeDue);
  }, [mode, sampleFlags]);

  // Avisos (não bloqueiam o cálculo): datas que contradizem o fluxo normal da reativação
  const dateWarnings = useMemo(() => {
    const w: { blocked?: string; reactivation?: string; nextDue?: string } = {};
    if (mode !== "reativacao") return w;
    if (due && blocked && dayDiff(due, blocked) < 0)
      w.blocked = "O bloqueio está antes do vencimento: nenhum dia de uso após o vencimento será contado.";
    if (reactivation && nextDue && dayDiff(reactivation, nextDue) < 0)
      w.reactivation = "A reativação está depois do próximo vencimento: nenhum dia futuro será contado.";
    if (reactivation && nextDue && dayDiff(reactivation, nextDue) + 1 > MAX_FUTURE_DAYS)
      w.nextDue = `O próximo vencimento está a ${dayDiff(reactivation, nextDue) + 1} dias da reativação: serão cobrados no máximo ${MAX_FUTURE_DAYS} dias.`;
    return w;
  }, [mode, due, blocked, reactivation, nextDue]);
  const hasDateWarnings = Object.keys(dateWarnings).length > 0;

  const calc = useMemo(() => {
    if (mode === "reativacao") {
      const daily = safe(m / 30);
      const baseUsedDays = due && blocked ? Math.max(0, dayDiff(due, blocked)) : 0;
      const safeExtraDays = Math.max(0, Math.floor(Number(extraDays) || 0));
      const usedDays = baseUsedDays + safeExtraDays;
      const futureDaysRaw = reactivation && nextDue ? Math.max(0, dayDiff(reactivation, nextDue) + 1) : 0;
      const futureDays = Math.min(futureDaysRaw, MAX_FUTURE_DAYS);
      const futureCapped = futureDaysRaw > MAX_FUTURE_DAYS;
      const baseValid = m > 0 && !!due && !!blocked && !!reactivation && !!nextDue;
      const used = safe(daily * usedDays),
        future = safe(daily * futureDays),
        raw = safe(used + future),
        rounded = round5(raw);
      return {
        daily,
        baseUsedDays,
        extraDays: safeExtraDays,
        usedDays,
        futureDays,
        futureDaysRaw,
        futureCapped,
        used,
        future,
        raw,
        rounded,
        total: rounded,
        // Total zerado (sem dias cobráveis, ou subtotal < R$ 2,50 que arredonda para 0) não gera mensagem
        valid: baseValid && rounded > 0,
        zeroTotal: baseValid && rounded <= 0,
      };
    }
    if (mode === "vencimento") {
      const daily = safe(m / 30),
        days = oldDue && newDue ? Math.max(0, dayDiff(oldDue, newDue)) : 0;
      const raw = safe(daily * days),
        rounded = round5(raw),
        fee = 1.2,
        total = safe(m + rounded + fee);
      return { daily, days, raw, rounded, fee, total, valid: m > 0 && !!oldDue && !!newDue && dayDiff(oldDue, newDue) > 0 };
    }
    const difference = safe(Math.abs(newM - oldM)),
      direction = newM > oldM ? "upgrade" : newM < oldM ? "downgrade" : "same",
      daily = safe(difference / 30),
      start = equipmentDate || currentDay;
    const days = upgradeDue && start ? Math.max(0, dayDiff(start, upgradeDue)) : 0;
    const raw = safe(daily * days),
      rounded = round5(raw),
      total = safe(newM + (direction === "downgrade" ? -rounded : rounded));
    return { difference, direction, daily, days, start, raw, rounded, total, valid: oldM > 0 && newM > 0 && direction !== "same" && !!upgradeDue && days > 0, discountExceedsInvoice: direction === "downgrade" && rounded > newM };
  }, [mode, m, due, blocked, reactivation, nextDue, extraDays, oldDue, newDue, oldM, newM, equipmentDate, upgradeDue, currentDay]);

  const messagesByChannel = useMemo<Record<MessageChannel, string>>(() => {
    // Sem dados válidos não existe mensagem: evita copiar um texto com "R$ 0,00" e datas "—"
    if (!(calc as any).valid) return { whatsapp: "", protocolo: "", formal: "" };
    if (mode === "reativacao") {
      const c = calc as any;
      const extraNote =
        c.extraDays > 0
          ? ` (sendo ${c.baseUsedDays} ${c.baseUsedDays === 1 ? "dia" : "dias"} do período até o bloqueio + ${c.extraDays} ${c.extraDays === 1 ? "dia adicional" : "dias adicionais"} de ajuste/desbloqueios)`
          : "";
      const extraShort = c.extraDays > 0 ? ` (${c.baseUsedDays}+${c.extraDays})` : "";
      const capNote = c.futureCapped ? ` (limitado ao máximo de ${MAX_FUTURE_DAYS} dias)` : "";
      const capShort = c.futureCapped ? ` (teto ${MAX_FUTURE_DAYS}d; reais: ${c.futureDaysRaw})` : "";
      return {
        whatsapp: `Verifiquei que a sua mensalidade é no valor de ${brl(m)}.\n\nPara regularizar e reativar a conexão, consideramos os dias em que o serviço foi utilizado após o vencimento do primeiro boleto e o período até o próximo ciclo.\n\nA sua conexão permaneceu ativa até o dia ${dateBR(blocked)} (${c.usedDays} dias após o vencimento de ${dateBR(due)}${extraNote}), e a ativação da conexão de ${dateBR(reactivation)} até o próximo vencimento em ${dateBR(nextDue)} corresponde a ${c.futureDays} dias de uso${capNote}.\n\nConsiderando a base diária de ${brl(c.daily)} (${brl(m)} ÷ 30 dias), o valor proporcional calculado para regularização é de *${brl(c.rounded)}*.\n\nEsse valor cobre o período em que o serviço foi utilizado e o período até o próximo vencimento.`,
        protocolo: `[CÁLCULO REATIVAÇÃO] Mensalidade: ${brl(m)} (${brl(c.daily)}/dia) | Venc. considerado: ${dateBR(due)} | Bloqueio: ${dateBR(blocked)} | Reativação: ${dateBR(reactivation)} | Próx. venc.: ${dateBR(nextDue)} | Dias: ${c.usedDays}${extraShort} usados + ${c.futureDays} futuros${capShort} = ${c.usedDays + c.futureDays}d | Bruto: ${brl(c.raw)} → Arredondado: ${brl(c.rounded)}.`,
        formal: `Prezado(a),\n\nInformamos o detalhamento referente à reativação do seu contrato, cuja mensalidade regular é de ${brl(m)} (equivalente a ${brl(c.daily)} por dia, considerando a base de 30 dias):\n\n• Período utilizado após o vencimento (${dateBR(due)} até ${dateBR(blocked)}): ${c.usedDays} dias${extraNote}.\n• Período da reativação até o próximo vencimento (${dateBR(reactivation)} até ${dateBR(nextDue)}): ${c.futureDays} dias${capNote}.\n\nO valor proporcional para regularização é de ${brl(c.rounded)}. Após a quitação deste valor, as cobranças seguintes seguem normalmente no valor integral de ${brl(m)}.\n\nPermanecemos à disposição para qualquer esclarecimento.`,
      };
    }
    if (mode === "vencimento") {
      const c = calc as any;
      return {
        whatsapp: `Quando há alteração da data de vencimento da fatura, é feito um ajuste proporcional para cobrir os dias entre o vencimento atual e o novo vencimento.\n\nNo seu caso, o vencimento passa de ${dateBR(oldDue)} para ${dateBR(newDue)}, o que representa ${c.days} dias adicionais (na base de ${brl(c.daily)}/dia, com mensalidade de ${brl(m)}).\n\nO valor proporcional referente a esse período é de *${brl(c.rounded)}*, acrescido da taxa de geração de boleto de *R$ 1,20*.\n\nO seu próximo pagamento será no dia ${dateBR(newDue)} no valor total de *${brl(c.total)}* (mensalidade de ${brl(m)} + proporcional de ${brl(c.rounded)} + taxa de R$ 1,20).\n\nNos meses seguintes, você segue normalmente com a mensalidade de ${brl(m)} na nova data de vencimento. Se estiver de acordo, confirme para realizarmos a alteração.`,
        protocolo: `[CÁLCULO TROCA DE VENCIMENTO] Mensalidade: ${brl(m)} (${brl(c.daily)}/dia) | Venc. atual: ${dateBR(oldDue)} → Novo venc.: ${dateBR(newDue)} (${c.days} dias adicionais) | Prop. bruto: ${brl(c.raw)} → Arredondado: ${brl(c.rounded)} + Taxa R$ 1,20 | Total próx. fatura: ${brl(c.total)}.`,
        formal: `Prezado(a),\n\nEm atenção à solicitação de alteração da data de vencimento da sua fatura de ${dateBR(oldDue)} para ${dateBR(newDue)}, apresentamos o demonstrativo referente aos ${c.days} dias adicionais de cobertura (mensalidade base de ${brl(m)}, equivalente a ${brl(c.daily)}/dia na base de 30 dias):\n\n• Mensalidade base: ${brl(m)}\n• Proporcional referente a ${c.days} dias: ${brl(c.rounded)}\n• Taxa de geração de boleto: R$ 1,20\n\nO valor total da próxima fatura com vencimento em ${dateBR(newDue)} será de ${brl(c.total)}. A partir dos ciclos seguintes, será cobrada apenas a mensalidade regular de ${brl(m)} na nova data escolhida.\n\nSolicitamos sua confirmação para darmos sequência ao procedimento.`,
      };
    }
    const c = calc as any;
    if (c.direction === "downgrade") {
      const whatsapp = "Gostaríamos de informar que, ao aceitar a alteração do plano, a vigência contratual será renovada por mais um ano. Dessa forma, o contrato não poderá ser rescindido antes deste prazo, pois estará sujeito a multa rescisória.\n\n" +
        "Conforme solicitado, a alteração do seu plano de " + brl(oldM) + " para " + brl(newM) + " gera uma redução no valor da mensalidade. Será concedido um desconto proporcional referente aos " + c.days + " dias considerados (" + dateBR(c.start) + " até " + dateBR(upgradeDue) + ").\n\n" +
        "Nova mensalidade: " + brl(newM) + "\nDesconto proporcional: " + brl(c.rounded) + "\n\n" +
        "O desconto será aplicado uma única vez na próxima mensalidade, com vencimento em " + dateBR(upgradeDue) + ". O valor estimado após o desconto será de *" + brl(c.total) + "*." +
        (c.discountExceedsInvoice ? " Atenção: o desconto calculado supera o valor da mensalidade; confira a aplicação do crédito antes de informar o valor final." : "") +
        "\n\n*Importante:* esse ajuste proporcional acontece somente uma vez, por conta da troca de plano. A partir do mês seguinte, você pagará apenas o valor fixo da nova mensalidade, sem adicionais.\n\n" +
        "Se estiver de acordo, envie uma foto de um documento de identidade com foto e assinatura do titular (CNH aberta ou RG frente e verso, juntamente com o CPF) para gerarmos o link de assinatura com o passo a passo. Assim que estiver assinado, confirmamos a agenda contigo.";
      return {
        whatsapp,
        protocolo: "[CÁLCULO DOWNGRADE DE PLANO] Plano atual: " + brl(oldM) + " → Novo plano: " + brl(newM) + " | Diferença: " + brl(c.difference) + "/mês (" + brl(c.daily) + "/dia) | Base inicial: " + dateBR(c.start) + " | Próx. venc.: " + dateBR(upgradeDue) + " (" + c.days + " dias) | Desconto bruto: " + brl(c.raw) + " → Arredondado: " + brl(c.rounded) + " | Valor após desconto: " + brl(c.total) + ".",
        formal: "Prezado(a),\n\nConforme solicitado, apresentamos o detalhamento financeiro referente ao downgrade do plano de " + brl(oldM) + " para " + brl(newM) + ".\n\nA diferença entre as mensalidades é de " + brl(c.difference) + " (" + brl(c.daily) + " por dia, considerando a base de 30 dias). Para o período de " + dateBR(c.start) + " até " + dateBR(upgradeDue) + ", correspondente a " + c.days + " dias, o desconto proporcional calculado é de " + brl(c.rounded) + ".\n\n• Nova mensalidade: " + brl(newM) + "\n• Desconto proporcional nesta fatura: " + brl(c.rounded) + "\n• Valor estimado após o desconto: " + brl(c.total) + "\n\nO desconto é aplicado uma única vez na próxima mensalidade. A partir do ciclo seguinte, será cobrado normalmente o valor integral de " + brl(newM) + ".\n\nPermanecemos à disposição para esclarecer qualquer dúvida."
      };
    }
    return {
      whatsapp: `Gostaríamos de informar que, ao aceitar o upgrade, a vigência contratual será renovada por mais um ano. Dessa forma, o contrato não poderá ser rescindido antes deste prazo, pois estará sujeito a multa rescisória.\n\nNa mudança de plano, é aplicado um valor proporcional referente ao período até o início do novo ciclo, cobrado junto com a nova mensalidade no próximo vencimento em ${dateBR(upgradeDue)}.\n\nNeste pagamento, você terá:\n\n• ${brl(newM)} referente ao novo plano mensal\n• ${brl(c.rounded)} referente ao proporcional da mudança de plano\n\nTotal da próxima cobrança: *${brl(c.total)}*.\n\n*Importante:* essa cobrança proporcional acontece somente uma vez, por conta da troca de plano. A partir do mês seguinte, você pagará apenas o valor fixo da nova mensalidade, sem adicionais.\n\nSe estiver de acordo, envie uma foto de um documento de identidade com foto e assinatura do titular (CNH aberta ou RG frente e verso, juntamente com o CPF) para gerarmos o link de assinatura com o passo a passo. Assim que estiver assinado, confirmamos a agenda contigo.`,
      protocolo: `[CÁLCULO UPGRADE DE PLANO] Plano atual: ${brl(oldM)} → Novo plano: ${brl(newM)} (dif. ${brl(c.difference)}/mês · ${brl(c.daily)}/dia) | Base inicial: ${dateBR(c.start)} | Próx. venc.: ${dateBR(upgradeDue)} (${c.days} dias) | Prop. bruto: ${brl(c.raw)} → Arredondado: ${brl(c.rounded)} | Total próx. fatura: ${brl(c.total)}.`,
      formal: `Prezado(a),\n\nConforme solicitado, segue o detalhamento financeiro referente à alteração de plano de ${brl(oldM)} para ${brl(newM)} (diferença mensal de ${brl(c.difference)}, equivalente a ${brl(c.daily)}/dia):\n\n• Proporcional da mudança de plano (${dateBR(c.start)} até ${dateBR(upgradeDue)} — ${c.days} dias): ${brl(c.rounded)}.\n• Valor da nova mensalidade integral: ${brl(newM)}.\n• Total previsto para o vencimento de ${dateBR(upgradeDue)}: ${brl(c.total)}.\n\nRessaltamos que a cobrança proporcional ocorre apenas nesta primeira fatura após a alteração; nos meses seguintes, será cobrado exclusivamente o valor fixo de ${brl(newM)}. A aceitação do upgrade implica renovação da vigência contratual por 12 meses.\n\nPara darmos continuidade à emissão do termo de aditivo para assinatura digital, solicitamos o envio de documento oficial com foto e assinatura do titular (CNH ou RG frente e verso e CPF).`,
    };
  }, [mode, calc, m, due, blocked, reactivation, nextDue, oldDue, newDue, oldM, newM, upgradeDue]);

  const message = messagesByChannel[channel];

  const save = () => {
    if (!(calc as any).valid) {
      setToast(
        (calc as any).zeroTotal
          ? "O total calculado é R$ 0,00. Confira as datas e os dias adicionais."
          : "Preencha os campos obrigatórios e confira as datas.",
      );
      return;
    }
    const c = calc as any;
    const item: Saved = {
      id: newId(),
      mode,
      title: mode === "upgrade" ? (c.direction === "downgrade" ? "Downgrade de plano" : "Upgrade de plano") : modes.find((x) => x.id === mode)!.label,
      total: c.total,
      date: today(),
      details:
        mode === "reativacao"
          ? `${c.usedDays}${c.extraDays > 0 ? ` (${c.baseUsedDays}+${c.extraDays})` : ""} + ${c.futureDays} dias · proporcional ${brl(c.raw)} → ${brl(c.rounded)}`
          : mode === "vencimento"
            ? `${c.days} dias · proporcional ${brl(c.rounded)} + taxa R$ 1,20`
            : `${c.days} dias · ${c.direction === "downgrade" ? "desconto" : "proporcional"} ${brl(c.rounded)}`,
    };
    setHistory((h) => [item, ...h].slice(0, HISTORY_LIMIT));
    setToast("Cálculo salvo no histórico deste dispositivo.");
  };

  const copy = async () => {
    if (!message) {
      setToast("Preencha os campos obrigatórios para gerar a mensagem.");
      return;
    }
    if (await copyText(message)) {
      setCopied(true);
      setToast("Mensagem copiada para a área de transferência.");
      setTimeout(() => setCopied(false), 2000);
    } else {
      setToast("Não foi possível copiar automaticamente. Selecione o texto e copie.");
    }
  };

  const copyProtocol = async () => {
    const text = messagesByChannel.protocolo;
    if (!text) {
      setToast("Preencha os campos obrigatórios para gerar o registro.");
      return;
    }
    if (await copyText(text)) {
      setCopiedProtocol(true);
      setToast("Resumo de protocolo copiado para colar no ERP.");
      setTimeout(() => setCopiedProtocol(false), 2000);
    } else {
      setToast("Não foi possível copiar automaticamente. Selecione o texto e copie.");
    }
  };

  const clearFields = () => {
    if (mode === "reativacao") {
      setMonthly("");
      setDue("");
      setBlocked("");
      setReactivation(today()); // a reativação normalmente é hoje: já vem preenchida, sem marcar como exemplo
      setNextDue("");
      setExtraDays(0);
      setSampleFlags((prev) => ({ ...prev, monthly: false, due: false, blocked: false, nextDue: false }));
    } else if (mode === "vencimento") {
      setMonthly("");
      setOldDue("");
      setNewDue("");
      setSampleFlags((prev) => ({ ...prev, monthly: false, oldDue: false, newDue: false }));
    } else {
      setOldPlan("");
      setNewPlan("");
      setEquipmentDate("");
      setUpgradeDue("");
      setSampleFlags((prev) => ({ ...prev, oldPlan: false, newPlan: false, upgradeDue: false }));
    }
    setToast("Campos limpos. Preencha os dados do cliente.");
  };

  const resetFields = () => {
    const defaultDates = getDefaultDates();
    setMonthly(DEFAULTS.monthly);
    setDue(defaultDates.due);
    setBlocked(defaultDates.blocked);
    setReactivation(today());
    setNextDue(defaultDates.nextDue);
    setExtraDays(0);
    setOldDue(defaultDates.oldDue);
    setNewDue(defaultDates.newDue);
    setOldPlan(DEFAULTS.oldPlan);
    setNewPlan(DEFAULTS.newPlan);
    setEquipmentDate("");
    setUpgradeDue(defaultDates.upgradeDue);
    setSampleFlags({
      monthly: true,
      due: true,
      blocked: true,
      nextDue: true,
      oldDue: true,
      newDue: true,
      oldPlan: true,
      newPlan: true,
      upgradeDue: true,
    });
    setToast("Valores de exemplo restaurados.");
  };

  const inputFields = () => {
    if (mode === "reativacao") {
      return (
        <>
          <div className="field-grid">
            <Field
              label="Valor da mensalidade"
              prefix="R$"
              currency
              value={monthly}
              onChange={(v) => {
                markEdited("monthly");
                setMonthly(v);
              }}
              placeholder="80,00"
              isSample={sampleFlags.monthly}
            />
            <Field
              label="Vencimento do boleto considerado"
              value={due}
              onChange={(v) => {
                markEdited("due");
                setDue(v);
              }}
              type="date"
              isSample={sampleFlags.due}
              tooltip="Data de vencimento do primeiro boleto em atraso que ocasionou o bloqueio do contrato."
            />
          </div>
          <div className="field-grid">
            <Field
              label="Data efetiva do bloqueio"
              value={blocked}
              onChange={(v) => {
                markEdited("blocked");
                setBlocked(v);
              }}
              type="date"
              isSample={sampleFlags.blocked}
              warning={dateWarnings.blocked}
              hint="Data em que o sistema bloqueou a conexão (considerando feriados/finais de semana)."
            />
            <Field
              label="Data da reativação"
              value={reactivation}
              onChange={setReactivation}
              type="date"
              warning={dateWarnings.reactivation}
            />
          </div>
          <Field
            label="Próximo vencimento"
            value={nextDue}
            onChange={(v) => {
              markEdited("nextDue");
              setNextDue(v);
            }}
            type="date"
            isSample={sampleFlags.nextDue}
            warning={dateWarnings.nextDue}
          />
          <div className="extra-days-box">
            <div className="extra-days-head">
              <div>
                <strong>Dias adicionais manuais (opcional)</strong>
                <p>
                  Opcional: digite a quantidade de dias a mais para somar ao cálculo — ideal para casos de <b>desbloqueios</b> ou outros ajustes extras de uso.
                </p>
              </div>
              <label className="extra-days-field">
                <span>Quantidade de dias a mais (opcional)</span>
                <div className="extra-days-input-wrap">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={extraDays === 0 ? "" : String(extraDays)}
                    placeholder="0"
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        setExtraDays(0);
                        return;
                      }
                      const parsed = Math.max(0, Math.floor(Number(raw)));
                      setExtraDays(Number.isFinite(parsed) ? parsed : 0);
                    }}
                  />
                  <span className="extra-days-unit">
                    {extraDays === 1 ? "dia extra" : "dias extras"}
                  </span>
                </div>
              </label>
            </div>
          </div>
          <div className="notice">
            <span className="notice-icon">ℹ</span>
            <div>
              A contagem futura inclui o dia da reativação e o próximo vencimento, limitada a {MAX_FUTURE_DAYS} dias. O período em atraso conta a partir do dia seguinte ao vencimento até o bloqueio{extraDays > 0 ? `, somando +${extraDays} ${extraDays === 1 ? "dia manual" : "dias manuais"} (total de ${c.usedDays} dias usados)` : ""}.
            </div>
          </div>
        </>
      );
    }
    if (mode === "vencimento") {
      return (
        <>
          <div className="field-grid">
            <Field
              label="Valor da mensalidade"
              prefix="R$"
              currency
              value={monthly}
              onChange={(v) => {
                markEdited("monthly");
                setMonthly(v);
              }}
              placeholder="80,00"
              isSample={sampleFlags.monthly}
            />
            <Field
              label="Vencimento atual"
              value={oldDue}
              onChange={(v) => {
                markEdited("oldDue");
                setOldDue(v);
              }}
              type="date"
              isSample={sampleFlags.oldDue}
            />
          </div>
          <Field
            label="Novo vencimento"
            value={newDue}
            onChange={(v) => {
              markEdited("newDue");
              setNewDue(v);
            }}
            type="date"
            isSample={sampleFlags.newDue}
          />
          <div className="notice">
            <span className="notice-icon">ℹ</span>
            <div>
              A taxa de geração de boleto de <strong>R$ 1,20</strong> é somada após o arredondamento do proporcional calculado entre as duas datas.
            </div>
          </div>
        </>
      );
    }
    return (
      <>
        <div className="field-grid">
          <Field
            label="Mensalidade atual"
            prefix="R$"
            currency
            value={oldPlan}
            onChange={(v) => {
              markEdited("oldPlan");
              setOldPlan(v);
            }}
            placeholder="100,00"
            isSample={sampleFlags.oldPlan}
          />
          <Field
            label="Nova mensalidade"
            prefix="R$"
            currency
            value={newPlan}
            onChange={(v) => {
              markEdited("newPlan");
              setNewPlan(v);
            }}
            placeholder="160,00"
            isSample={sampleFlags.newPlan}
          />
        </div>
        <div className="field-grid">
          <Field
            label="Data da troca do equipamento (opcional)"
            value={equipmentDate}
            onChange={setEquipmentDate}
            type="date"
            required={false}
            hint="Campo opcional: se ficar em branco, será usada a data de hoje."
          />
          <Field
            label="Próximo vencimento"
            value={upgradeDue}
            onChange={(v) => {
              markEdited("upgradeDue");
              setUpgradeDue(v);
            }}
            type="date"
            isSample={sampleFlags.upgradeDue}
          />
        </div>
        <div className="notice">
          <span className="notice-icon">ℹ</span>
          <div>
            O sistema identifica automaticamente a operação: se a nova mensalidade for maior, calcula o proporcional a cobrar (upgrade); se for menor, calcula o desconto proporcional a aplicar uma única vez na próxima mensalidade (downgrade).
          </div>
        </div>
      </>
    );
  };

  const c = calc as any;
  const activeModeObj = modes.find((x) => x.id === mode)!;

  const renderHowItWorksSteps = () => {
    if (mode === "reativacao") {
      return (
        <div className="how-steps">
          <div className="how-step">
            <span className="how-num">1</span>
            <div>
              <strong>Valor diário da mensalidade (÷ 30)</strong>
              <p>
                Dividimos a mensalidade de <b>{brl(m)}</b> por <b>30 dias</b> (base padrão do cálculo) para encontrar o custo diário do serviço.
              </p>
              <code>
                {brl(m)} ÷ 30 = {brl(c.daily)} por dia
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">2</span>
            <div>
              <strong>Dias utilizados após o vencimento até o bloqueio</strong>
              <p>
                Calculamos a diferença de dias entre o vencimento considerado (<b>{dateBR(due)}</b>) e a data efetiva do bloqueio (<b>{dateBR(blocked)}</b>){c.extraDays > 0 ? <> e somamos <b>+{c.extraDays} {c.extraDays === 1 ? "dia manual" : "dias manuais"}</b> (ex.: desbloqueios ou ajustes extras)</> : ""} antes de multiplicar pelo valor diário.
              </p>
              <code>
                {c.extraDays > 0 ? `${c.baseUsedDays} + ${c.extraDays} = ` : ""}{c.usedDays} dias × {brl(c.daily)} = {brl(c.used)}
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">3</span>
            <div>
              <strong>Dias da reativação até o próximo vencimento (inclusivo)</strong>
              <p>
                Contamos da data da reativação (<b>{dateBR(reactivation)}</b>) até o próximo vencimento (<b>{dateBR(nextDue)}</b>) incluindo ambos os dias (<code>+ 1</code>), limitamos a <b>{MAX_FUTURE_DAYS} dias</b>{c.futureCapped ? <> (o período real seria de <b>{c.futureDaysRaw} dias</b>)</> : ""} e multiplicamos pelo valor diário.
              </p>
              <code>
                {c.futureDays} dias × {brl(c.daily)} = {brl(c.future)}
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">4</span>
            <div>
              <strong>Soma e arredondamento para múltiplo de R$ 5,00</strong>
              <p>
                Somamos os dois períodos (<b>{brl(c.used)} + {brl(c.future)} = {brl(c.raw)}</b>) e arredondamos o resultado para o <b>múltiplo de R$ 5,00 mais próximo</b>.
              </p>
              <code>
                Subtotal {brl(c.raw)} → Arredondado: {brl(c.rounded)} (Total: {brl(c.total)})
              </code>
            </div>
          </div>
        </div>
      );
    }

    if (mode === "vencimento") {
      return (
        <div className="how-steps">
          <div className="how-step">
            <span className="how-num">1</span>
            <div>
              <strong>Valor diário da mensalidade (÷ 30)</strong>
              <p>
                Dividimos a mensalidade de <b>{brl(m)}</b> por <b>30 dias</b> para obter o valor proporcional de cada dia adicional.
              </p>
              <code>
                {brl(m)} ÷ 30 = {brl(c.daily)} por dia
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">2</span>
            <div>
              <strong>Intervalo entre o vencimento atual e o novo vencimento</strong>
              <p>
                Calculamos quantos dias existem entre o vencimento atual (<b>{dateBR(oldDue)}</b>) e o novo vencimento (<b>{dateBR(newDue)}</b>) e multiplicamos pelo valor diário.
              </p>
              <code>
                {c.days} dias × {brl(c.daily)} = {brl(c.raw)} (bruto)
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">3</span>
            <div>
              <strong>Arredondamento do proporcional (múltiplo de R$ 5,00)</strong>
              <p>
                O valor proporcional bruto de <b>{brl(c.raw)}</b> é arredondado para o múltiplo de <b>R$ 5,00</b> mais próximo.
              </p>
              <code>
                {brl(c.raw)} → Proporcional arredondado: {brl(c.rounded)}
              </code>
            </div>
          </div>

          <div className="how-step">
            <span className="how-num">4</span>
            <div>
              <strong>Soma com a mensalidade e taxa de boleto (R$ 1,20)</strong>
              <p>
                Ao valor final do próximo pagamento somamos a mensalidade base (<b>{brl(m)}</b>), o proporcional arredondado (<b>{brl(c.rounded)}</b>) e a taxa fixa de geração de boleto de <b>R$ 1,20</b>.
              </p>
              <code>
                {brl(m)} + {brl(c.rounded)} + R$ 1,20 = {brl(c.total)}
              </code>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="how-steps">
        <div className="how-step">
          <span className="how-num">1</span>
          <div>
            <strong>Diferença mensal entre os planos</strong>
            <p>
              Subtraímos a mensalidade atual (<b>{brl(oldM)}</b>) da nova mensalidade (<b>{brl(newM)}</b>). O proporcional incide apenas sobre essa diferença.
            </p>
            <code>
              {brl(newM)} − {brl(oldM)} = {brl(c.difference)} de diferença
            </code>
          </div>
        </div>

        <div className="how-step">
          <span className="how-num">2</span>
          <div>
            <strong>Valor diário da diferença (÷ 30)</strong>
            <p>
              Dividimos a diferença mensal de <b>{brl(c.difference)}</b> por <b>30 dias</b> para achar o valor proporcional por dia.
            </p>
            <code>
              {brl(c.difference)} ÷ 30 = {brl(c.daily)} por dia
            </code>
          </div>
        </div>

        <div className="how-step">
          <span className="how-num">3</span>
          <div>
            <strong>Dias até o próximo vencimento e arredondamento</strong>
            <p>
              Contamos os dias entre a data inicial considerada (<b>{dateBR(c.start)}</b>{!equipmentDate ? " — hoje, pois o campo opcional está vazio" : ""}) e o próximo vencimento (<b>{dateBR(upgradeDue)}</b>), multiplicamos pelo valor diário e arredondamos para o múltiplo de <b>R$ 5,00</b> mais próximo.
            </p>
            <code>
              {c.days} dias × {brl(c.daily)} = {brl(c.raw)} → Arredondado: {brl(c.rounded)}
            </code>
          </div>
        </div>

        <div className="how-step">
          <span className="how-num">4</span>
          <div>
            <strong>{c.direction === "downgrade" ? "Desconto na próxima mensalidade" : "Total da próxima cobrança"}</strong>
            <p>
              {c.direction === "downgrade" ? <>O desconto proporcional de <b>{brl(c.rounded)}</b> é subtraído da nova mensalidade (<b>{brl(newM)}</b>) uma única vez.</> : <>Na próxima fatura, o cliente paga a nova mensalidade (<b>{brl(newM)}</b>) mais o proporcional único da mudança de plano (<b>{brl(c.rounded)}</b>).</>}
            </p>
            <code>
              {c.direction === "downgrade" ? brl(newM) + " − " + brl(c.rounded) + " = " + brl(c.total) : brl(newM) + " + " + brl(c.rounded) + " = " + brl(c.total)}
            </code>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-glow" />
        <div className="brand">
          <div className="brand-logo-frame">
            <img className="brand-logo" src="/vitalnet-logo.png" alt="Vital Net Telecom" />
          </div>
          <div className="brand-text">
            <span className="brand-pill">PORTAL SAC</span>
            <small>Proporcionais</small>
          </div>
        </div>

        <div className="side-label">MÓDULOS DE CÁLCULO</div>
        <nav aria-label="Calculadoras disponíveis">
          {modes.map((item) => (
            <button
              key={item.id}
              className={mode === item.id ? "nav-item active" : "nav-item"}
              onClick={() => {
                setMode(item.id);
                setCopied(false);
              }}
            >
              <span className="nav-icon">{item.icon}</span>
              <span className="nav-meta">
                <strong>{item.label}</strong>
                <small>{item.short}</small>
              </span>
              {mode === item.id && <span className="nav-dot" />}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className={`history-link ${showHistory ? "is-open" : ""}`}
            aria-haspopup="dialog"
            aria-expanded={showHistory}
            onClick={() => setShowHistory(true)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>Histórico de cálculos</span>
            {history.length > 0 && <em className="history-badge">{history.length}</em>}
          </button>

          <div className="side-foot">
            <strong>Vital Net Telecom</strong>
            <span>Uso interno · Criado por Giliel</span>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <div className="eyebrow">CENTRAL DE ATENDIMENTO · VITAL NET TELECOM</div>
            <h1>Calculadora de Proporcionais</h1>
            <p>Simule valores com precisão, confira a memória de cálculo e copie a resposta pronta para o cliente.</p>
          </div>
          <div className="top-status">
            <button
              type="button"
              className="how-btn"
              onClick={() => setShowHowItWorks(true)}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
              <span>Como funciona o cálculo</span>
            </button>
            <div className="status-pill">
              <span className="status-dot" />
              <span>Cálculo instantâneo</span>
            </div>
            <div className="avatar" title="Setor de Atendimento ao Cliente">SAC</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <span className="section-kicker">MÓDULO ATIVO</span>
              <h2>{mode === "upgrade" && c.direction === "downgrade" ? "Downgrade de plano" : mode === "upgrade" && c.direction === "upgrade" ? "Upgrade de plano" : activeModeObj.label}</h2>
              <p>{activeModeObj.short}.</p>
            </div>
            <div className="welcome-actions">
              <button
                type="button"
                className="how-btn how-btn-compact"
                onClick={() => setShowHowItWorks(true)}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <span>Como funciona o cálculo</span>
              </button>
              <button type="button" className="how-btn how-btn-compact" onClick={() => setShowHistory(true)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>Histórico{history.length > 0 ? ` (${history.length})` : ""}</span>
              </button>
              <span className="mode-chip">
                <span className="chip-icon">{activeModeObj.icon}</span>
                {activeModeObj.badge}
              </span>
            </div>
          </div>

          <div className="workspace">
            <section className="panel input-panel">
              <div className="panel-heading">
                <div className="heading-left">
                  <span className="step">01</span>
                  <div>
                    <h3>Parâmetros da simulação</h3>
                    <p>O cálculo e a mensagem são atualizados em tempo real enquanto você preenche.</p>
                  </div>
                </div>
                <span className="required-note">Campos obrigatórios</span>
              </div>

              <div className="form-body">
                {hasSampleValues && (
                  <div className="sample-banner">
                    <span className="sample-banner-dot" />
                    <span>
                      Há campos preenchidos com <strong>valores de exemplo</strong>. Altere-os ou clique em{" "}
                      <button type="button" className="sample-inline-link" onClick={clearFields}>
                        Limpar campos
                      </button>{" "}
                      para iniciar um novo atendimento.
                    </span>
                  </div>
                )}
                {inputFields()}
              </div>

              <div className="form-actions">
                <div className="realtime-hint">
                  <span className="realtime-dot" />
                  <span>Cálculo em tempo real ao digitar</span>
                </div>
                <div className="secondary-actions">
                  <button type="button" className="text-btn clear-btn" onClick={clearFields}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                      <path d="M10 11v6M14 11v6" />
                      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                    </svg>
                    <span>Limpar campos</span>
                  </button>
                  <button type="button" className="text-btn restore-btn" onClick={resetFields}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                      <path d="M3 3v5h5" />
                    </svg>
                    <span>Restaurar exemplo</span>
                  </button>
                </div>
              </div>
            </section>

            <section className="panel result-panel">
              <div className="panel-heading">
                <div className="heading-left">
                  <span className="step step-cyan">02</span>
                  <div>
                    <h3>Memória de cálculo</h3>
                    <p>Detalhamento diário, arredondamento e total.</p>
                  </div>
                </div>
                <span className="live-tag">
                  <span /> TEMPO REAL
                </span>
              </div>

              <div className="result-body">
                {mode === "reativacao" ? (
                  <>
                    <div className="metric-grid">
                      <div className="metric">
                        <small>Valor diário (÷ 30)</small>
                        <strong>{brl(c.daily)}</strong>
                      </div>
                      <div className="metric">
                        <small>Total de dias</small>
                        <strong>
                          {c.usedDays + c.futureDays} <em>dias</em>
                        </strong>
                      </div>
                    </div>
                    <ResultLine
                      label={
                        c.extraDays > 0
                          ? `${c.usedDays} dias usados (${c.baseUsedDays} base + ${c.extraDays} manual)`
                          : `${c.usedDays} dias usados após o vencimento`
                      }
                      value={brl(c.used)}
                    />
                    <ResultLine label={`${c.futureDays} dias até o próximo vencimento${c.futureCapped ? " (teto)" : ""}`} value={brl(c.future)} />
                    <ResultLine label="Subtotal antes do arredondamento" value={brl(c.raw)} muted />
                    <div className="rounding-note">
                      <span>✦</span> Arredondado para o múltiplo de <strong>R$ 5,00</strong> mais próximo
                    </div>
                  </>
                ) : mode === "vencimento" ? (
                  <>
                    <div className="metric-grid">
                      <div className="metric">
                        <small>Valor diário (÷ 30)</small>
                        <strong>{brl(c.daily)}</strong>
                      </div>
                      <div className="metric">
                        <small>Dias adicionais</small>
                        <strong>
                          {c.days} <em>dias</em>
                        </strong>
                      </div>
                    </div>
                    <ResultLine label="Proporcional bruto" value={brl(c.raw)} />
                    <ResultLine label="Proporcional arredondado" value={brl(c.rounded)} highlight />
                    <ResultLine label="Taxa de geração de boleto" value={brl(1.2)} />
                    <ResultLine label="Mensalidade base" value={brl(m)} muted />
                    <div className="rounding-note">
                      <span>✦</span> Proporcional arredondado ao múltiplo de <strong>R$ 5,00</strong> + taxa fixa
                    </div>
                  </>
                ) : (
                  <>
                    <div className="metric-grid">
                      <div className="metric">
                        <small>Diferença mensal</small>
                        <strong>{brl(c.difference)}</strong>
                      </div>
                      <div className="metric">
                        <small>Dias restantes</small>
                        <strong>
                          {c.days} <em>dias</em>
                        </strong>
                      </div>
                    </div>
                    <ResultLine label="Valor diário da diferença" value={brl(c.daily)} />
                    <ResultLine label="Proporcional bruto" value={brl(c.raw)} />
                    <ResultLine label="Proporcional arredondado" value={brl(c.rounded)} highlight />
                    <ResultLine label="Nova mensalidade fixa" value={brl(newM)} muted />
                    <div className="rounding-note">
                      <span>✦</span> Arredondado para o múltiplo de <strong>R$ 5,00</strong> mais próximo
                    </div>
                  </>
                )}

                <div className="total-card">
                  <div className="total-card-bg" />
                  <div className="total-info">
                    <small>
                      {mode === "reativacao"
                        ? "VALOR PROPORCIONAL A PAGAR"
                        : mode === "vencimento"
                          ? "PRÓXIMO PAGAMENTO (COM TAXA)"
                          : c.direction === "downgrade" ? "PRÓXIMA MENSALIDADE − DESCONTO" : "PRÓXIMA MENSALIDADE + PROPORCIONAL"}
                    </small>
                    <strong>{brl(c.total)}</strong>
                    <span>
                      {mode === "reativacao"
                        ? "Valor final após arredondamento"
                        : mode === "vencimento"
                          ? "Mensalidade + proporcional + R$ 1,20"
                          : c.direction === "downgrade" ? "Nova mensalidade menos desconto proporcional" : "Nova mensalidade + proporcional único"}
                    </span>
                  </div>
                  <div className="total-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </div>
                </div>

                <div className="compare-card" aria-label="Resumo comparativo antes e depois">
                  <div className="compare-head">
                    <span className="compare-title">Comparativo antes × depois</span>
                    {c.valid && (
                      <span
                        className={`compare-delta ${
                          mode === "reativacao"
                            ? c.total < m
                              ? "is-discount"
                              : c.total > m
                                ? "is-increase"
                                : "is-neutral"
                            : c.direction === "downgrade" ? "is-discount" : "is-increase"
                        }`}
                      >
                        {mode === "reativacao"
                          ? c.total === m
                            ? "Igual à mensalidade"
                            : `${c.total > m ? "+" : "−"}${brl(Math.abs(safe(c.total - m)))} vs. mensalidade`
                          : mode === "vencimento"
                            ? `+${brl(safe(c.total - m))} no 1º boleto`
                            : c.direction === "downgrade" ? "−" + brl(c.rounded) + " de desconto · " + brl(c.difference) + "/mês a menos" : `+${brl(c.rounded)} único + ${brl(c.difference)}/mês`}
                      </span>
                    )}
                  </div>

                  <div className="compare-grid">
                    <div className="compare-col is-before">
                      <span className="compare-tag">Cenário atual</span>
                      {mode === "reativacao" ? (
                        <>
                          <strong>{brl(m)}</strong>
                          <small>Mensalidade padrão (30d)</small>
                          <em>Venc. base: {dateBR(due)}</em>
                        </>
                      ) : mode === "vencimento" ? (
                        <>
                          <strong>{brl(m)}</strong>
                          <small>Mensalidade atual</small>
                          <em>Venc. atual: {dateBR(oldDue)}</em>
                        </>
                      ) : (
                        <>
                          <strong>{brl(oldM)}</strong>
                          <small>Plano anterior</small>
                          <em>Vigência até {dateBR(upgradeDue)}</em>
                        </>
                      )}
                    </div>

                    <div className="compare-arrow" aria-hidden="true">→</div>

                    <div className="compare-col is-after">
                      <span className="compare-tag">Cenário ajustado</span>
                      {mode === "reativacao" ? (
                        <>
                          <strong>{brl(c.total)}</strong>
                          <small>{c.usedDays + c.futureDays} dias proporcionais</small>
                          <em>Próx. venc.: {dateBR(nextDue)}</em>
                        </>
                      ) : mode === "vencimento" ? (
                        <>
                          <strong>{brl(c.total)}</strong>
                          <small>1ª fatura (+{c.days}d + taxa)</small>
                          <em>Novo venc.: {dateBR(newDue)}</em>
                        </>
                      ) : (
                        <>
                          <strong>{brl(c.total)}</strong>
                          <small>{c.direction === "downgrade" ? "1ª fatura com desconto · depois" : "1ª fatura · depois"} {brl(newM)}/mês</small>
                          <em>Venc.: {dateBR(upgradeDue)}</em>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {c.valid && hasDateWarnings && (
                  <div className="validation">
                    <strong>Confira as datas.</strong> {Object.values(dateWarnings).join(" ")} Se estiver correto, siga normalmente; se não, ajuste os campos destacados em amarelo.
                  </div>
                )}

                {!c.valid && c.zeroTotal && (
                  <div className="validation">
                    <strong>Total zerado.</strong> Com estas datas não há dias cobráveis, ou o subtotal é menor que R$ 2,50 e arredonda para R$ 0,00. Confira as datas e os dias adicionais.
                  </div>
                )}

                {mode === "upgrade" && c.valid && c.discountExceedsInvoice && (
                  <div className="validation">
                    <strong>Atenção:</strong> o desconto proporcional calculado ({brl(c.rounded)}) é maior que a nova mensalidade ({brl(newM)}). Confira como o crédito excedente será tratado antes de informar o valor final ao cliente.
                  </div>
                )}

                {!c.valid && !c.zeroTotal && (
                  <div className="validation">
                    Existem campos obrigatórios vazios ou datas fora de ordem. Revise os campos destacados em vermelho.
                  </div>
                )}

                <button className="save-btn" onClick={save} disabled={!c.valid}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
                    <polyline points="17 21 17 13 7 13 7 21" />
                    <polyline points="7 3 7 8 15 8" />
                  </svg>
                  Salvar simulação no histórico
                </button>
              </div>
            </section>
          </div>

          <section className="panel message-panel">
            <div className="panel-heading">
              <div className="heading-left">
                <span className="step step-blue">03</span>
                <div>
                  <h3>Mensagem e registro do atendimento</h3>
                  <p>Alterne entre o formato para o cliente ou registro rápido de protocolo.</p>
                </div>
              </div>
              <div className="message-actions">
                {channel !== "protocolo" && (
                  <button
                    type="button"
                    className={`copy-proto-btn ${copiedProtocol ? "is-copied" : ""}`}
                    onClick={copyProtocol}
                    disabled={!messagesByChannel.protocolo}
                    title="Copiar resumo em linha única para colar no protocolo do Voalle"
                  >
                    {copiedProtocol ? (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Protocolo copiado!
                      </>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                          <line x1="16" y1="13" x2="8" y2="13" />
                          <line x1="16" y1="17" x2="8" y2="17" />
                        </svg>
                        Copiar p/ Protocolo
                      </>
                    )}
                  </button>
                )}
                <button className={`copy-btn ${copied ? "is-copied" : ""}`} onClick={copy} disabled={!message}>
                  {copied ? (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                      Mensagem copiada!
                    </>
                  ) : (
                    <>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                      Copiar mensagem
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="channel-bar" role="tablist" aria-label="Formato da mensagem">
              <div className="channel-tabs">
                {channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    role="tab"
                    aria-selected={channel === ch.id}
                    className={`channel-tab ${channel === ch.id ? "active" : ""}`}
                    onClick={() => {
                      setChannel(ch.id);
                      setCopied(false);
                    }}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
              <span className="channel-hint">{channels.find((ch) => ch.id === channel)?.hint}</span>
            </div>

            <textarea
              className={`message-box ${channel === "protocolo" ? "is-protocol" : ""}`}
              value={message}
              readOnly
              placeholder="A mensagem aparece aqui assim que todos os campos obrigatórios estiverem preenchidos e as datas estiverem em ordem."
            />
            <div className="message-footer">
              <span>
                {channel === "protocolo"
                  ? "Registro interno — inclui valor bruto e valor arredondado para histórico no ERP."
                  : "Aviso interno: o texto ao cliente já exibe direto o valor final arredondado (sem mencionar o bruto ou o arredondamento)."}
              </span>
              <span className="wa-badge">● {channels.find((ch) => ch.id === channel)?.badge}</span>
            </div>
          </section>

          <footer className="footer">
            <div>
              <strong>VITAL NET TELECOM</strong> <span>•</span> Ferramenta interna de apoio <span>•</span> Confira os critérios vigentes antes de efetivar cobranças.
            </div>
            <p className="confidential-note">
              <strong>Aviso sobre o sistema:</strong> Este sistema é de uso exclusivamente interno. Seu conteúdo, telas e regras não devem ser divulgados, compartilhados ou encaminhados a pessoas externas à empresa (a mensagem gerada no Passo 03 destina-se ao envio ao cliente).
            </p>
          </footer>
        </div>
      </main>

      {showHistory && (
        <>
          <div className="drawer-overlay" onClick={() => setShowHistory(false)} />
          <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="history-title">
            <div className="drawer-head">
              <div>
                <h3 id="history-title">Histórico de simulações</h3>
                <p>Armazenado exclusivamente neste navegador.</p>
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                className="drawer-close"
                aria-label="Fechar histórico"
                onClick={() => setShowHistory(false)}
              >
                ×
              </button>
            </div>

            <div className="drawer-body">
              {history.length === 0 ? (
                <p className="empty">Nenhuma simulação salva neste dispositivo ainda. Use “Salvar simulação no histórico” para guardar um resultado.</p>
              ) : (
                <div className="history-list">
                  {history.map((h) => (
                    <div className="history-row" key={h.id}>
                      <div>
                        <strong>{h.title}</strong>
                        <small>
                          {dateBR(h.date)} · {h.details}
                        </small>
                      </div>
                      <b>{brl(h.total)}</b>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {history.length > 0 && (
              <div className="drawer-foot">
                <span>
                  {history.length} {history.length === 1 ? "simulação salva" : "simulações salvas"}
                </span>
                <button
                  type="button"
                  className="text-btn danger-btn"
                  onClick={() => {
                    if (confirm("Deseja apagar todo o histórico salvo neste navegador?")) setHistory([]);
                  }}
                >
                  Limpar tudo
                </button>
              </div>
            )}
          </aside>
        </>
      )}

      {showHowItWorks && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="how-modal-title"
          onClick={() => setShowHowItWorks(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="modal-kicker">DETALHAMENTO · {activeModeObj.badge}</span>
                <h3 id="how-modal-title">Como funciona o cálculo — {activeModeObj.label}</h3>
              </div>
              <button
                type="button"
                className="modal-close"
                aria-label="Fechar janela"
                onClick={() => setShowHowItWorks(false)}
              >
                ×
              </button>
            </div>

            <div className="modal-body">{renderHowItWorksSteps()}</div>

            <div className="modal-footer">
              <span>Valores baseados na simulação atual</span>
              <button
                type="button"
                className="modal-done-btn"
                onClick={() => setShowHowItWorks(false)}
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" onClick={() => setToast("")}>
          <span className="toast-dot" />
          <span>{toast}</span>
          <button aria-label="Fechar aviso">×</button>
        </div>
      )}
    </div>
  );
}
