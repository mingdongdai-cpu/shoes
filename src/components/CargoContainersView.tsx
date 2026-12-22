import { useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronDown, Container, FileText, Package, Pencil, Plus, Ship, Trash2, X, XCircle } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { CARGO_CONTAINER_STATUSES, type CargoContainer, type CargoContainerItem, type CargoContainerStatus, type Product } from '../types';
import { buildCargoContainerItems, compareCargoContainers, findCargoItemProduct, getCargoContainerCardDate, resolveCargoContainerBoxes } from '../lib/cargoContainers';
import { isOrderDate } from '../lib/customerOrders';
import { getLocalToday } from '../lib/timeWindow';

interface CargoContainersViewProps {
  containers: CargoContainer[];
  products: Product[];
  canEdit: boolean;
  saveCargoContainer: (input: {
    id?: string;
    containerNumber: string;
    billOfLadingNumber: string;
    arrivalDate: string | null;
    status: CargoContainerStatus;
    remark: string;
    cargoBoxes: number;
    items: CargoContainerItem[];
  }) => Promise<boolean>;
}

interface DraftLine {
  id: number;
  productId: string;
  productName: string;
  boxes: string;
}

function isPendingStatus(status: CargoContainerStatus): boolean {
  return status === '在途';
}

function getStatusClass(status: CargoContainerStatus): string {
  if (status === '到库') return 'bg-forest/10 text-forest';
  if (status === '到港') return 'bg-ochre/10 text-ochre';
  return 'bg-brass/10 text-brass';
}

// Type-to-filter product field, matching the stock in/out product search.
function CargoProductPicker({ products, productId, productName, disabled, onChange }: {
  products: Product[];
  productId: string;
  productName: string;
  disabled: boolean;
  onChange: (productId: string, productName: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const selectedProduct = products.find((product) => product.id === productId);
  const filteredProducts = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return keyword ? products.filter((product) => product.name.toLowerCase().includes(keyword)) : products;
  }, [products, query]);
  const displayValue = selectedProduct ? selectedProduct.name : productId ? `${productName}（商品管理中没有）` : query;

  return (
    <div className="relative">
      <input
        type="text"
        value={displayValue}
        onChange={(event) => {
          setQuery(event.target.value);
          if (productId) onChange('', '');
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        disabled={disabled}
        placeholder="输入商品名称搜索..."
        className="w-full rounded-lg px-3 py-2.5 pr-9 font-bold"
      />
      {productId && !disabled && (
        <button type="button" onClick={() => { onChange('', ''); setQuery(''); }} className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600" aria-label="清除产品"><XCircle size={16} /></button>
      )}
      {isOpen && !productId && (
        <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-sm">
          {filteredProducts.length > 0 ? filteredProducts.map((product) => (
            <button
              key={product.id}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onChange(product.id, product.name);
                setQuery('');
                setIsOpen(false);
              }}
              className="w-full border-b border-stone-200 px-4 py-3 text-left transition-colors last:border-0 hover:bg-oxblood/10"
            >
              <div className="font-bold text-stone-900">{product.name}</div>
              <div className="text-xs font-bold text-stone-500">规格: {product.spec} 个/箱</div>
            </button>
          )) : (
            <div className="px-4 py-3 text-sm font-bold italic text-stone-400">未找到匹配商品</div>
          )}
        </div>
      )}
    </div>
  );
}

export function CargoContainersView({ containers, products, canEdit, saveCargoContainer }: CargoContainersViewProps) {
  const nextLineId = useRef(1);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isArrivalSummaryOpen, setIsArrivalSummaryOpen] = useState(false);
  const [editingContainer, setEditingContainer] = useState<CargoContainer | null>(null);
  const [containerNumber, setContainerNumber] = useState('');
  const [billOfLadingNumber, setBillOfLadingNumber] = useState('');
  const [arrivalDate, setArrivalDate] = useState('');
  const [stockConfirmCargo, setStockConfirmCargo] = useState<CargoContainer | null>(null);
  const [portConfirmCargo, setPortConfirmCargo] = useState<CargoContainer | null>(null);
  const [saveBlocker, setSaveBlocker] = useState<{ title: string; description: string; names: string[] } | null>(null);
  const [status, setStatus] = useState<CargoContainerStatus | ''>('');
  const [remark, setRemark] = useState('');
  const [cargoBoxes, setCargoBoxes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [expandedStatus, setExpandedStatus] = useState<CargoContainerStatus | null>('在途');
  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const sortedProducts = useMemo(
    () => [...products].sort((left, right) => left.name.localeCompare(right.name)),
    [products]
  );
  const sortedContainers = useMemo(() => [...containers].sort(compareCargoContainers), [containers]);
  const pendingCount = containers.filter((item) => isPendingStatus(item.status)).length;
  const arrivalsByDate = useMemo(() => {
    const counts = new Map<string | null, number>();
    for (const cargo of containers) {
      if (isPendingStatus(cargo.status)) counts.set(cargo.arrivalDate, (counts.get(cargo.arrivalDate) ?? 0) + 1);
    }
    return [...counts].sort(([left], [right]) => {
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return left.localeCompare(right);
    });
  }, [containers]);
  const arrivedCount = containers.filter((item) => item.status === '到港').length;
  const stockedCount = containers.filter((item) => item.status === '到库').length;
  const totalBoxes = containers.reduce((total, item) => total + item.cargoBoxes, 0);

  const resetForm = () => {
    setEditingContainer(null);
    setContainerNumber('');
    setBillOfLadingNumber('');
    setArrivalDate('');
    setStatus('');
    setRemark('');
    setCargoBoxes('');
    setLines([]);
    setErrorMessage('');
  };

  const openCreateForm = () => {
    resetForm();
    setIsFormOpen(true);
  };

  const openEditForm = (cargo: CargoContainer) => {
    setEditingContainer(cargo);
    setContainerNumber(cargo.containerNumber);
    setBillOfLadingNumber(cargo.billOfLadingNumber);
    setArrivalDate(cargo.arrivalDate ?? '');
    setStatus(cargo.status);
    setRemark(cargo.remark);
    setCargoBoxes(String(cargo.cargoBoxes));
    setLines(cargo.items.map((item) => {
      const product = findCargoItemProduct(products, item.productId, item.productName);
      const line = { id: nextLineId.current, productId: product?.id ?? item.productId, productName: item.productName, boxes: String(item.boxes) };
      nextLineId.current += 1;
      return line;
    }));
    setErrorMessage('');
    setIsFormOpen(true);
  };

  // Stocked-in items must stay as recorded; changing them needs the stock to be taken back first.
  const itemsLocked = editingContainer !== null && editingContainer.stockInTransactionIds.length > 0 && status === '到库';

  const closeForm = () => {
    if (isSaving) return;
    setIsFormOpen(false);
    resetForm();
  };

  const addLine = () => {
    setLines((current) => [...current, { id: nextLineId.current, productId: '', productName: '', boxes: '' }]);
    nextLineId.current += 1;
  };

  const updateLine = (id: number, patch: Partial<Pick<DraftLine, 'productId' | 'productName' | 'boxes'>>) => {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  };

  const removeLine = (id: number) => {
    setLines((current) => current.filter((line) => line.id !== id));
  };

  const persistCargoContainer = async (input: Parameters<typeof saveCargoContainer>[0]) => {
    setIsSaving(true);
    try {
      const saved = await saveCargoContainer(input);
      if (saved) {
        setIsFormOpen(false);
        resetForm();
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '货柜保存失败');
    } finally {
      setIsSaving(false);
    }
  };

  const getSaveBlocker = (
    itemLines: readonly Pick<DraftLine, 'productId' | 'productName'>[],
    becomesStocked: boolean
  ): { title: string; description: string; names: string[] } | null => {
    if (becomesStocked && itemLines.length === 0) {
      return { title: '没有产品明细', description: '到库会自动入库，请先在“货柜产品”中录入产品和箱数，再改为到库保存。', names: [] };
    }
    const missingNames = itemLines
      .filter((line) => !findCargoItemProduct(products, line.productId, line.productName))
      .map((line) => line.productName);
    return missingNames.length > 0
      ? { title: '商品管理中没有这些商品', description: '请先在商品管理补录或重新上架同名商品，再回来保存货柜；本次没有保存，也没有入库。', names: missingNames }
      : null;
  };

  const requestStockArrivedContainer = (cargo: CargoContainer) => {
    const blocker = getSaveBlocker(cargo.items, true);
    if (blocker) setSaveBlocker(blocker);
    else setStockConfirmCargo(cargo);
  };

  // Marks an in-transit container as arrived at port; nothing is stocked in yet.
  const markContainerAtPort = async (cargo: CargoContainer) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await saveCargoContainer({
        id: cargo.id,
        containerNumber: cargo.containerNumber,
        billOfLadingNumber: cargo.billOfLadingNumber,
        arrivalDate: cargo.arrivalDate,
        status: '到港',
        remark: cargo.remark,
        cargoBoxes: cargo.cargoBoxes,
        items: cargo.items
      });
    } finally {
      setIsSaving(false);
      setPortConfirmCargo(null);
    }
  };

  const stockArrivedContainer = async (cargo: CargoContainer) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const items = buildCargoContainerItems(cargo.items.map((item) => ({
        product: findCargoItemProduct(products, item.productId, item.productName)!,
        boxes: item.boxes
      })));
      await saveCargoContainer({
        id: cargo.id,
        containerNumber: cargo.containerNumber,
        billOfLadingNumber: cargo.billOfLadingNumber,
        arrivalDate: cargo.arrivalDate,
        status: '到库',
        remark: cargo.remark,
        cargoBoxes: resolveCargoContainerBoxes(items, cargo.cargoBoxes),
        items
      });
    } catch (error) {
      setSaveBlocker({ title: '无法到库', description: error instanceof Error ? error.message : '货柜内容无效，请打开编辑检查产品明细。', names: [] });
    } finally {
      setIsSaving(false);
      setStockConfirmCargo(null);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;

    const normalizedNumber = containerNumber.trim();
    const normalizedBillNumber = billOfLadingNumber.trim();
    if (!normalizedNumber || normalizedNumber.length > 80) {
      setErrorMessage('请输入有效的货柜号码');
      return;
    }
    if (!normalizedBillNumber || normalizedBillNumber.length > 80) {
      setErrorMessage('请输入有效的提单号');
      return;
    }
    if (arrivalDate && !isOrderDate(arrivalDate)) {
      setErrorMessage('请选择有效的预计到港日期');
      return;
    }
    if (!status) {
      setErrorMessage('请选择货柜当前状态');
      return;
    }
    if (!Number.isInteger(Number(cargoBoxes)) || Number(cargoBoxes) <= 0) {
      setErrorMessage('请输入有效的货物总箱数');
      return;
    }
    if (remark.trim().length > 1000) {
      setErrorMessage('备注不能超过1000个字符');
      return;
    }

    try {
      const enteredLines = lines.filter((line) => line.productId || line.boxes.trim());
      if (enteredLines.some((line) => !line.productId || !line.boxes.trim())) {
        throw new Error('产品和箱数需要成对填写');
      }
      const blocker = getSaveBlocker(enteredLines, status === '到库' && editingContainer?.status !== '到库');
      if (blocker) {
        setErrorMessage('');
        setSaveBlocker(blocker);
        return;
      }
      const draftLines = enteredLines.map((line) => ({
        product: findCargoItemProduct(products, line.productId, line.productName)!,
        boxes: Number(line.boxes)
      }));
      const items = buildCargoContainerItems(draftLines);
      const resolvedBoxes = resolveCargoContainerBoxes(items, Number(cargoBoxes));
      if (resolvedBoxes !== Number(cargoBoxes)) throw new Error('货物总箱数须与产品箱数合计一致');

      setErrorMessage('');
      void persistCargoContainer({
        id: editingContainer?.id,
        containerNumber: normalizedNumber,
        billOfLadingNumber: normalizedBillNumber,
        arrivalDate: arrivalDate || null,
        status,
        remark: remark.trim(),
        cargoBoxes: resolvedBoxes,
        items
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : '货柜内容无效');
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Only one status group is open at a time; opening another closes the current one.
  const toggleStatus = (statusToToggle: CargoContainerStatus) => {
    setExpandedStatus((current) => current === statusToToggle ? null : statusToToggle);
  };

  return (
    <div className="page-shell space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="eyebrow">CARGO CONTAINERS</span>
          <h1 className="display-title mt-2 text-3xl sm:text-4xl">货柜情况</h1>
          <p className="mt-2 text-sm text-stone-500">查看货柜号、提单号、预计到港日期、当前状态和货物明细。</p>
        </div>
        {canEdit && (
          <button type="button" onClick={openCreateForm} className="button-primary flex min-h-11 items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold">
            <Plus size={17} />录入货柜
          </button>
        )}
      </header>

      <section className="grid gap-px overflow-hidden rounded-xl border border-stone-200 bg-stone-200 sm:grid-cols-2 lg:grid-cols-5" aria-label="货柜汇总">
        <div className="bg-[var(--surface)] p-5"><span className="metric-label">货柜总数</span><strong className="mt-2 block text-3xl font-semibold text-stone-900">{containers.length}</strong></div>
        <button type="button" onClick={() => setIsArrivalSummaryOpen(true)} aria-haspopup="dialog" className="bg-[var(--surface)] p-5 text-left hover:bg-stone-50" title="查看在途货柜预计到港日期">
          <span className="flex items-center justify-between"><span className="metric-label">在途货柜</span><CalendarDays size={17} className="text-stone-400" /></span>
          <strong className="mt-2 block text-3xl font-semibold text-[var(--oxblood)]">{pendingCount}</strong>
        </button>
        <div className="bg-[var(--surface)] p-5"><span className="metric-label">到港货柜</span><strong className="mt-2 block text-3xl font-semibold text-ochre">{arrivedCount}</strong></div>
        <div className="bg-[var(--surface)] p-5"><span className="metric-label">到库货柜</span><strong className="mt-2 block text-3xl font-semibold text-[var(--forest)]">{stockedCount}</strong></div>
        <div className="bg-[var(--surface)] p-5"><span className="metric-label">货物总箱数</span><strong className="mt-2 block text-3xl font-semibold text-[var(--forest)]">{totalBoxes.toLocaleString('zh-CN')}</strong></div>
      </section>

      <AnimatePresence>
        {isArrivalSummaryOpen && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-stone-950/30 p-4" onMouseDown={() => setIsArrivalSummaryOpen(false)}>
            <motion.section initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} role="dialog" aria-modal="true" aria-labelledby="cargo-arrivals-title" onMouseDown={(event) => event.stopPropagation()} className="surface w-full max-w-sm rounded-xl border border-stone-200">
              <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
                <h2 id="cargo-arrivals-title" className="text-lg font-bold text-stone-900">在途货柜预计到港</h2>
                <button type="button" onClick={() => setIsArrivalSummaryOpen(false)} className="button-secondary button-icon" aria-label="关闭到港日期统计"><X size={18} /></button>
              </div>
              <div className="divide-y divide-stone-100 px-5">
                {arrivalsByDate.map(([date, count]) => (
                  <div key={date ?? 'undated'} className="flex items-center justify-between py-4">
                    <span className="font-semibold text-stone-800">{date ?? '预计到港日期待定'}</span>
                    <span className="font-bold text-[var(--oxblood)]">{count} 个货柜</span>
                  </div>
                ))}
              </div>
              <p className="border-t border-stone-200 px-5 py-3 text-sm text-stone-500">在途共 {pendingCount} 个货柜</p>
            </motion.section>
          </div>
        )}
      </AnimatePresence>

      <section className="surface overflow-hidden rounded-xl border border-stone-200">
        <div className="flex items-center gap-3 border-b border-stone-200 px-5 py-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-ochre/10 text-ochre"><Container size={20} /></span>
          <div><h2 className="text-lg font-bold text-stone-900">全部货柜</h2><p className="text-xs text-stone-500">在途货柜按预计到港日期排列，日期待定的排在最前面</p></div>
        </div>

        {sortedContainers.length === 0 ? (
          <div className="flex min-h-72 flex-col items-center justify-center px-6 text-center">
            <Ship size={38} className="text-stone-300" />
            <h3 className="mt-4 text-lg font-bold text-stone-800">还没有货柜记录</h3>
            {canEdit && <p className="mt-1 text-sm text-stone-500">点击“录入货柜”添加第一条货柜资料。</p>}
          </div>
        ) : (
          <div className="divide-y divide-stone-200">
            {CARGO_CONTAINER_STATUSES.map((groupStatus) => {
              const groupContainers = sortedContainers.filter((cargo) => cargo.status === groupStatus);
              const groupExpanded = expandedStatus === groupStatus;
              return (
                <section key={groupStatus} aria-label={`${groupStatus}货柜`}>
                  <h3>
                    <button type="button" onClick={() => toggleStatus(groupStatus)} aria-expanded={groupExpanded} className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-stone-50">
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${getStatusClass(groupStatus)}`}>{groupStatus}</span>
                      <span className="text-sm text-stone-500">{groupContainers.length} 个货柜</span>
                      <ChevronDown size={19} className={`ml-auto text-stone-400 transition-transform ${groupExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  </h3>
                  {groupExpanded && (groupContainers.length === 0 ? (
                    <p className="border-t border-stone-100 px-5 py-8 text-center text-sm text-stone-500">暂无{groupStatus}货柜</p>
                  ) : (
                    <div className="divide-y divide-stone-100 border-t border-stone-100">
                      {groupContainers.map((cargo) => {
              const expanded = expandedIds.has(cargo.id);
              const cardDate = getCargoContainerCardDate(cargo);
              return (
                <article key={cargo.id}>
                  <div className="flex items-stretch">
                    <button type="button" onClick={() => toggleExpanded(cargo.id)} className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 px-5 py-4 text-left hover:bg-stone-50" aria-expanded={expanded}>
                      <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-stone-100 text-stone-600"><Container size={19} /></span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-center gap-2"><strong className="truncate text-base text-stone-900">{cargo.containerNumber}</strong><span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${getStatusClass(cargo.status)}`}>{cargo.status}</span></span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                          <span className="inline-flex items-center gap-1.5"><FileText size={13} />提单号 {cargo.billOfLadingNumber}</span>
                          <span className="inline-flex items-center gap-1.5"><CalendarDays size={13} />{cardDate.label} <strong className="text-base font-bold text-stone-900">{cardDate.value}</strong></span>
                          {cargo.items.length > 0 && <span>{cargo.items.length} 个产品</span>}
                          <span>{cargo.cargoBoxes.toLocaleString('zh-CN')} 箱</span>
                        </span>
                        {cargo.remark && <span className="mt-1.5 block truncate text-xs text-stone-500">备注：{cargo.remark}</span>}
                      </span>
                      <ChevronDown size={19} className={`text-stone-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                    </button>
                    {canEdit && (
                      <div className="flex shrink-0 flex-col items-center justify-center gap-2 py-3 pr-4">
                        <button type="button" onClick={() => openEditForm(cargo)} className="button-icon text-[var(--forest)]" aria-label={`编辑货柜 ${cargo.containerNumber}`}><Pencil size={17} /></button>
                        {cargo.status === '在途' && <button type="button" onClick={() => setPortConfirmCargo(cargo)} disabled={isSaving} className="button-secondary rounded-lg px-3 py-1.5 text-sm font-bold disabled:opacity-50" aria-label={`货柜 ${cargo.containerNumber} 到港`}>到港</button>}
                        {cargo.status === '到港' && <button type="button" onClick={() => requestStockArrivedContainer(cargo)} disabled={isSaving} className="button-primary rounded-lg px-3 py-1.5 text-sm font-bold disabled:opacity-50" aria-label={`货柜 ${cargo.containerNumber} 到库`}>到库</button>}
                      </div>
                    )}
                  </div>

                  {expanded && (
                    <div className="border-t border-stone-100 bg-stone-50/70 px-5 py-4">
                      <dl className="mb-4 grid gap-3 rounded-lg border border-stone-200 bg-white p-4 text-sm sm:grid-cols-3">
                        <div><dt className="text-xs text-stone-500">提单号</dt><dd className="mt-1 font-bold text-stone-900">{cargo.billOfLadingNumber}</dd></div>
                        <div><dt className="text-xs text-stone-500">当前状态</dt><dd className="mt-1 font-bold text-stone-900">{cargo.status}</dd></div>
                        <div><dt className="text-xs text-stone-500">货物总箱数</dt><dd className="mt-1 font-bold text-stone-900">{cargo.cargoBoxes.toLocaleString('zh-CN')} 箱</dd></div>
                        <div className="sm:col-span-3"><dt className="text-xs text-stone-500">备注</dt><dd className="mt-1 whitespace-pre-wrap text-stone-700">{cargo.remark || '—'}</dd></div>
                      </dl>
                      {cargo.items.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-stone-300 bg-white px-5 py-8 text-center text-sm text-stone-500">源文件只记录了货物总箱数，暂无产品型号明细。</div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[560px] text-sm">
                            <thead><tr className="text-left text-xs uppercase tracking-wide text-stone-500"><th className="px-4 py-3">产品型号</th><th className="px-4 py-3">规格</th><th className="px-4 py-3">箱数</th><th className="px-4 py-3">总件数</th></tr></thead>
                            <tbody className="divide-y divide-stone-200 bg-white">
                              {cargo.items.map((item) => <tr key={item.productId}><td className="px-4 py-3 font-bold text-stone-900">{item.productName}</td><td className="px-4 py-3 text-stone-600">{item.spec} 个/箱</td><td className="px-4 py-3 text-stone-800">{item.boxes.toLocaleString('zh-CN')} 箱</td><td className="px-4 py-3 text-stone-600">{item.quantity.toLocaleString('zh-CN')} 个</td></tr>)}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
                      })}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </section>

      <AnimatePresence>
        {canEdit && isFormOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/30 p-4" onMouseDown={closeForm}>
            <motion.section initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} className="surface max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-stone-200" role="dialog" aria-modal="true" aria-labelledby="cargo-form-title" onMouseDown={(event) => event.stopPropagation()}>
              <div className="flex items-start justify-between border-b border-stone-200 px-6 py-5">
                <div><span className="eyebrow">{editingContainer ? 'EDIT CONTAINER' : 'NEW CONTAINER'}</span><h2 id="cargo-form-title" className="mt-1 text-2xl font-bold text-stone-900">{editingContainer ? '编辑货柜' : '录入货柜'}</h2></div>
                <button type="button" onClick={closeForm} className="button-secondary button-icon" aria-label="关闭"><X size={18} /></button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6 p-6">
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="space-y-2 text-sm font-bold text-stone-700"><span>货柜号码 <span aria-hidden="true" className="text-danger">*</span></span><input value={containerNumber} onChange={(event) => setContainerNumber(event.target.value)} placeholder="例如：TCNU4672626" maxLength={80} required className="w-full rounded-lg px-4 py-3" autoFocus /></label>
                  <label className="space-y-2 text-sm font-bold text-stone-700"><span>提单号 <span aria-hidden="true" className="text-danger">*</span></span><input value={billOfLadingNumber} onChange={(event) => setBillOfLadingNumber(event.target.value)} placeholder="例如：NGRI60788000" maxLength={80} required className="w-full rounded-lg px-4 py-3" /></label>
                  <label className="space-y-2 text-sm font-bold text-stone-700"><span>预计到港日期（可选）</span><input type="date" value={arrivalDate} onChange={(event) => setArrivalDate(event.target.value)} className="w-full rounded-lg px-4 py-3" /></label>
                  <label className="space-y-2 text-sm font-bold text-stone-700"><span>当前状态 <span aria-hidden="true" className="text-danger">*</span></span><select value={status} onChange={(event) => setStatus(event.target.value as CargoContainerStatus | '')} required className="w-full rounded-lg px-4 py-3"><option value="">请选择状态</option>{CARGO_CONTAINER_STATUSES.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
                  <label className="space-y-2 text-sm font-bold text-stone-700 sm:col-span-2"><span>货物总箱数 <span aria-hidden="true" className="text-danger">*</span></span><input type="number" min="1" step="1" inputMode="numeric" value={cargoBoxes} onChange={(event) => setCargoBoxes(event.target.value)} disabled={itemsLocked} placeholder="请输入货物总箱数" required className="w-full rounded-lg px-4 py-3" /><span className="block text-xs font-normal text-stone-500">填写的总箱数须与产品明细箱数合计一致。</span></label>
                  <label className="space-y-2 text-sm font-bold text-stone-700 sm:col-span-2"><span>备注</span><textarea value={remark} onChange={(event) => setRemark(event.target.value)} placeholder="填写中转、卸船或其他说明" maxLength={1000} rows={3} className="w-full resize-y rounded-lg px-4 py-3" /></label>
                </div>

                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-4"><div><h3 className="text-base font-bold text-stone-900">货柜产品</h3><p className="mt-1 text-xs text-stone-500">{itemsLocked ? '该货柜已按以下明细自动入库；改回到港或在途会扣回这些库存，之后才能修改明细。' : '改为到库必须先录入产品明细；保存后以下产品会按当天日期自动入库。'}</p></div><button type="button" onClick={addLine} disabled={itemsLocked} className="button-secondary flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-bold"><Plus size={16} />添加产品</button></div>
                  {lines.length > 0 && <div className="space-y-3">{lines.map((line, index) => (
                    <div key={line.id} className="grid gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:grid-cols-[minmax(0,1fr)_160px_auto] sm:items-end">
                      <div className="space-y-2 text-sm font-bold text-stone-700"><span>产品 {index + 1}</span><CargoProductPicker products={sortedProducts} productId={line.productId} productName={line.productName} disabled={itemsLocked} onChange={(productId, productName) => updateLine(line.id, { productId, productName })} /></div>
                      <label className="space-y-2 text-sm font-bold text-stone-700"><span>箱数</span><input type="number" min="1" step="1" inputMode="numeric" value={line.boxes} onChange={(event) => updateLine(line.id, { boxes: event.target.value })} disabled={itemsLocked} placeholder="输入箱数" className="w-full rounded-lg px-3 py-2.5" /></label>
                      <button type="button" onClick={() => removeLine(line.id)} disabled={itemsLocked} className="button-secondary button-icon text-danger disabled:opacity-40" aria-label={`删除产品 ${index + 1}`}><Trash2 size={17} /></button>
                    </div>
                  ))}</div>}
                </section>

                {errorMessage && <p role="alert" className="rounded-lg border border-danger/25 bg-danger/10 px-4 py-3 text-sm font-semibold text-danger">{errorMessage}</p>}
                {/* Stays pinned to the bottom of the dialog while a long product list scrolls. */}
                <div className="sticky bottom-0 z-10 -mx-6 -mb-6 flex flex-col-reverse gap-3 border-t border-stone-200 bg-[var(--surface)] px-6 py-4 sm:flex-row sm:justify-end">
                  <button type="button" onClick={closeForm} disabled={isSaving} className="button-secondary rounded-lg px-5 py-3 text-sm font-bold">取消</button>
                  <button type="submit" disabled={isSaving} className="button-primary flex items-center justify-center gap-2 rounded-lg px-5 py-3 text-sm font-bold disabled:opacity-50"><Package size={17} />{isSaving ? '保存中…' : editingContainer ? '保存修改' : '保存货柜'}</button>
                </div>
              </form>
            </motion.section>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {canEdit && portConfirmCargo && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/40 p-4">
            <motion.section initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} role="alertdialog" aria-modal="true" aria-labelledby="cargo-port-confirm-title" className="surface w-full max-w-sm rounded-xl border border-stone-200">
              <div className="border-b border-stone-200 px-6 py-5">
                <h2 id="cargo-port-confirm-title" className="text-xl font-bold text-stone-900">确认货柜到港？</h2>
                <p className="mt-1 text-sm text-stone-500">确认后货柜从在途改为到港，不会入库；之后在到港货柜里点「到库」才会入库。</p>
              </div>
              <div className="px-6 py-4">
                <p className="font-bold text-stone-900">{portConfirmCargo.containerNumber}</p>
                <p className="mt-1 text-sm text-stone-500">提单号 {portConfirmCargo.billOfLadingNumber} · {portConfirmCargo.cargoBoxes.toLocaleString('zh-CN')} 箱</p>
              </div>
              <div className="flex justify-end gap-3 border-t border-stone-200 px-6 py-4">
                <button type="button" onClick={() => setPortConfirmCargo(null)} disabled={isSaving} className="button-secondary rounded-lg px-5 py-3 text-sm font-bold">取消</button>
                <button type="button" onClick={() => void markContainerAtPort(portConfirmCargo)} disabled={isSaving} className="button-primary rounded-lg px-5 py-3 text-sm font-bold disabled:opacity-50">{isSaving ? '保存中…' : '确认到港'}</button>
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {canEdit && stockConfirmCargo && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/40 p-4">
            <motion.section initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} role="alertdialog" aria-modal="true" aria-labelledby="cargo-stock-confirm-title" className="surface w-full max-w-sm rounded-xl border border-stone-200">
              <div className="border-b border-stone-200 px-6 py-5">
                <h2 id="cargo-stock-confirm-title" className="text-xl font-bold text-stone-900">确认货柜到库？</h2>
                <p className="mt-1 text-sm text-stone-500">确认后货柜改为到库，以下产品按今天 {getLocalToday()} 自动入库。</p>
              </div>
              <div className="px-6 py-4">
                <p className="font-bold text-stone-900">{stockConfirmCargo.containerNumber}</p>
                <ul className="mt-2 divide-y divide-stone-100 text-sm">
                  {stockConfirmCargo.items.map((item) => <li key={item.productId} className="flex justify-between gap-4 py-2"><span className="font-semibold text-stone-800">{item.productName}</span><span className="text-stone-600">{item.boxes.toLocaleString('zh-CN')} 箱</span></li>)}
                </ul>
                <p className="mt-2 border-t border-stone-200 pt-3 text-right text-sm font-bold text-stone-900">合计 {stockConfirmCargo.cargoBoxes.toLocaleString('zh-CN')} 箱</p>
              </div>
              <div className="flex justify-end gap-3 border-t border-stone-200 px-6 py-4">
                <button type="button" onClick={() => setStockConfirmCargo(null)} disabled={isSaving} className="button-secondary rounded-lg px-5 py-3 text-sm font-bold">取消</button>
                <button type="button" onClick={() => void stockArrivedContainer(stockConfirmCargo)} disabled={isSaving} className="button-primary rounded-lg px-5 py-3 text-sm font-bold disabled:opacity-50">{isSaving ? '入库中…' : '确认到库'}</button>
              </div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {canEdit && saveBlocker && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-stone-950/40 p-4">
            <motion.section initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }} role="alertdialog" aria-modal="true" aria-labelledby="cargo-save-blocker-title" className="surface w-full max-w-sm rounded-xl border border-stone-200">
              <div className="flex items-start gap-3 border-b border-stone-200 px-6 py-5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-danger/10 text-danger"><AlertTriangle size={20} /></span>
                <div>
                  <h2 id="cargo-save-blocker-title" className="text-xl font-bold text-stone-900">{saveBlocker.title}</h2>
                  <p className="mt-1 text-sm text-stone-500">{saveBlocker.description}</p>
                </div>
              </div>
              {saveBlocker.names.length > 0 && <ul className="divide-y divide-stone-100 border-b border-stone-200 px-6">
                {saveBlocker.names.map((name) => <li key={name} className="py-3 font-bold text-stone-900">{name}</li>)}
              </ul>}
              <div className="flex justify-end px-6 py-4"><button type="button" onClick={() => setSaveBlocker(null)} className="button-primary rounded-lg px-5 py-3 text-sm font-bold">知道了</button></div>
            </motion.section>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
