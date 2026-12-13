import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  catalogRemoveBarcode,
  catalogRemoveImage,
  catalogUploadImage,
  useCatalogAddBarcode,
  useCatalogAddPresentation,
  useCatalogCategories,
  useCatalogGet,
  useCatalogUpdate,
  useCatalogUpdatePresentation,
} from "@/api/generated/catalog-controller/catalog-controller";
import type { PresentationView, ProductView } from "@/api/generated/model";
import { errorMessage } from "@/api/http";
import { useCan } from "@/auth/useSession";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { Icon } from "@/components/icons";
import { ImagePicker } from "@/components/ImagePicker";
import { Page } from "@/components/Page";
import {
  Button,
  Card,
  CardTitle,
  Field,
  inputClass,
  Modal,
  Notice,
  Pill,
  selectClass,
  Skeleton,
} from "@/components/ui";
import { cx } from "@/lib/cx";
import { prepareImage } from "@/lib/image";
import { dec, money, parseAmount } from "@/lib/money";

export const Route = createFileRoute("/_app/catalogo/$productId")({
  component: ProductPage,
});

function useRefreshProduct() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({
      predicate: (q) => String(q.queryKey[0]).includes("/products"),
    });
}

function ProductPage() {
  const { productId } = Route.useParams();
  const product = useCatalogGet(productId);
  const canManage = useCan("CATALOG_MANAGE");
  const [editing, setEditing] = useState<PresentationView | "new" | null>(null);
  const p = product.data;

  if (product.isPending)
    return (
      <Page title="Producto">{<Skeleton className="h-96 rounded-3xl" />}</Page>
    );
  if (product.error || !p)
    return (
      <Page title="Producto">
        {<Notice>{errorMessage(product.error)}</Notice>}
      </Page>
    );

  const presentations = [...(p.presentations ?? [])].sort((a, b) =>
    dec(a.factorToBase).comparedTo(dec(b.factorToBase)),
  );
  return (
    <Page
      title={p.name}
      subtitle={`${p.internalCode} · unidad base: ${p.baseUnit?.name}`}
      actions={
        <>
          <Link
            to="/catalogo"
            className="inline-flex h-11 items-center rounded-full bg-white px-5 text-sm font-bold text-ink hover:bg-soft"
          >
            ← Catálogo
          </Link>
          {canManage && (
            <Button onClick={() => setEditing("new")}>+ Presentación</Button>
          )}
        </>
      }
    >
      <div className="flex flex-wrap items-start gap-5">
        <Card
          className="flex min-w-0 flex-[3_1_520px] flex-col gap-3"
          aria-label="Presentaciones"
        >
          <CardTitle
            title="Presentaciones"
            subtitle="Cómo se vende y se compra: pieza, media docena, caja…"
          />
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {presentations.map((x) => (
              <PresentationRow
                key={x.id}
                product={p}
                presentation={x}
                canManage={canManage}
                onEdit={() => setEditing(x)}
              />
            ))}
          </ul>
        </Card>
        {canManage ? <ProductForm product={p} /> : <ProductFacts product={p} />}
      </div>
      <PresentationModal
        product={p}
        target={editing}
        onClose={() => setEditing(null)}
      />
    </Page>
  );
}

function PresentationRow({
  product,
  presentation: x,
  canManage,
  onEdit,
}: {
  product: ProductView;
  presentation: PresentationView;
  canManage: boolean;
  onEdit: () => void;
}) {
  const refresh = useRefreshProduct();
  const add = useCatalogAddBarcode();
  const [barcode, setBarcode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const addBarcode = (value: string) =>
    add.mutate(
      { id: x.id!, data: { barcode: value } },
      { onSuccess: async () => (setBarcode(""), await refresh()) },
    );
  const unit = product.baseUnit?.abbreviation ?? "";
  return (
    <li
      className={cx(
        "flex flex-col gap-2.5 rounded-[18px] p-3.5",
        x.active ? "bg-frame" : "bg-frame opacity-60",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col">
          <span className="flex flex-wrap items-center gap-2 font-bold">
            {x.name}
            {x.base && <Pill tone="solid">Base</Pill>}
            {!x.active && <Pill tone="neutral">Inactiva</Pill>}
          </span>
          <span className="text-xs text-muted">
            {x.code} · {dec(x.factorToBase).toString()} {unit} ·{" "}
            {[x.saleEnabled && "se vende", x.purchaseEnabled && "se compra"]
              .filter(Boolean)
              .join(" y ") || "sin uso"}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="tabular text-lg font-extrabold">
            {x.saleEnabled && x.salePrice ? money(x.salePrice) : "—"}
          </span>
          {canManage && (
            <Button variant="white" className="h-9 px-4" onClick={onEdit}>
              Editar
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs font-bold text-ink-2">Códigos de barras:</span>
        {(x.barcodes ?? []).length === 0 && (
          <span className="text-xs text-muted">ninguno</span>
        )}
        {x.barcodes?.map((b) => (
          <span
            key={b}
            className="inline-flex items-center gap-1 rounded-full bg-white py-0.5 pr-1 pl-2.5 font-mono text-xs"
          >
            {b}
            {canManage && (
              <button
                type="button"
                aria-label={`Quitar código ${b}`}
                className="flex size-5 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-red-soft hover:text-red-ink"
                onClick={async () => {
                  setRemoveError(null);
                  try {
                    await catalogRemoveBarcode(x.id!, b);
                    await refresh();
                  } catch (e) {
                    setRemoveError(errorMessage(e));
                  }
                }}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {canManage && (
          <form
            className="flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (barcode.trim()) addBarcode(barcode.trim());
            }}
          >
            <label htmlFor={`bc-${x.id}`} className="sr-only">
              Agregar código de barras a {x.name}
            </label>
            <input
              id={`bc-${x.id}`}
              placeholder="Escanear o escribir"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="h-8 w-40 rounded-full border border-line bg-white px-3 font-mono text-xs focus:border-pine focus:outline-none"
            />
            <Button
              type="submit"
              variant="soft"
              className="h-8 px-3 text-xs"
              busy={add.isPending}
              disabled={!barcode.trim()}
            >
              Agregar
            </Button>
            <Button
              type="button"
              variant="soft"
              className="h-8 px-3"
              aria-label={`Escanear código para ${x.name}`}
              onClick={() => setScanning(true)}
            >
              <Icon name="scan" size={15} />
            </Button>
          </form>
        )}
      </div>
      {canManage && (
        <BarcodeScanner
          open={scanning}
          onClose={() => setScanning(false)}
          onScan={addBarcode}
        />
      )}
      {!!(add.error || removeError) && (
        <Notice>{removeError ?? errorMessage(add.error)}</Notice>
      )}
    </li>
  );
}

function ProductFacts({ product: p }: { product: ProductView }) {
  return (
    <Card className="flex flex-[2_1_300px] flex-col gap-2 text-sm">
      <CardTitle title="Datos del producto" />
      <p className="m-0">{p.description || "Sin descripción."}</p>
      <p className="m-0 text-muted">
        {p.controlsInventory
          ? `Lleva inventario${p.minimumStock ? ` · mínimo ${p.minimumStock}` : ""}`
          : "No lleva inventario"}
      </p>
    </Card>
  );
}

function ProductForm({ product: p }: { product: ProductView }) {
  const refresh = useRefreshProduct();
  const categories = useCatalogCategories();
  const update = useCatalogUpdate();
  const [name, setName] = useState(p.name ?? "");
  const [description, setDescription] = useState(p.description ?? "");
  const [categoryId, setCategoryId] = useState(p.categoryId ?? "");
  const [controls, setControls] = useState(p.controlsInventory ?? true);
  const [minimum, setMinimum] = useState(p.minimumStock ?? "");
  const [active, setActive] = useState(p.active ?? true);
  const snapshot = JSON.stringify([
    name,
    description,
    categoryId,
    controls,
    minimum,
    active,
  ]);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const saved = savedSnapshot === snapshot;
  const minimumValid = !minimum || /^\d+(\.\d+)?$/.test(minimum);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState<unknown>(null);
  const changeImage = async (action: () => Promise<unknown>) => {
    setImageBusy(true);
    setImageError(null);
    try {
      await action();
      await refresh();
    } catch (e) {
      setImageError(e);
    } finally {
      setImageBusy(false);
    }
  };

  return (
    <Card className="flex flex-[2_1_320px] flex-col gap-3.5">
      <CardTitle
        title="Datos del producto"
        subtitle={`Código ${p.internalCode}`}
      />
      <div className={cx(imageBusy && "pointer-events-none opacity-60")}>
        <ImagePicker
          file={null}
          currentUrl={p.imageUrl}
          onChange={(file) =>
            file && void changeImage(async () => catalogUploadImage(p.id!, { file: await prepareImage(file) }))
          }
          onRemove={() => void changeImage(() => catalogRemoveImage(p.id!))}
        />
      </div>
      {!!imageError && <Notice>{errorMessage(imageError)}</Notice>}
      <form
        className="flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !minimumValid) return;
          update.mutate(
            {
              id: p.id!,
              data: {
                name: name.trim(),
                description: description.trim() || undefined,
                categoryId: categoryId || undefined,
                baseUnitCode: p.baseUnit!.code!,
                controlsInventory: controls,
                minimumStock: controls && minimum ? minimum : undefined,
                imageUrl: p.imageUrl,
                active,
              },
            },
            {
              onSuccess: async () => (
                await refresh(),
                setSavedSnapshot(snapshot)
              ),
            },
          );
        }}
      >
        <Field label="Nombre" htmlFor="e-name">
          <input
            id="e-name"
            maxLength={180}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Descripción" htmlFor="e-desc">
          <input
            id="e-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Categoría" htmlFor="e-cat">
          <select
            id="e-cat"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className={selectClass}
          >
            <option value="">Sin categoría</option>
            {categories.data
              ?.filter((c) => c.active || c.id === categoryId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={controls}
            onChange={(e) => setControls(e.target.checked)}
            className="size-4 accent-[var(--color-pine)]"
          />
          Llevar inventario
        </label>
        {controls && (
          <Field
            label={`Existencia mínima (${p.baseUnit?.abbreviation})`}
            htmlFor="e-min"
            hint="Avisa cuando quede menos."
            error={minimumValid ? undefined : "Escribe una cantidad"}
          >
            <input
              id="e-min"
              inputMode="decimal"
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
              className={inputClass}
            />
          </Field>
        )}
        <label className="flex cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="size-4 accent-[var(--color-pine)]"
          />
          Activo (aparece en los celulares)
        </label>
        {p.currentCostBase && (
          <p className="m-0 text-[13px] text-muted">
            Costo actual: {money(p.currentCostBase)} por{" "}
            {p.baseUnit?.abbreviation}
          </p>
        )}
        {!!update.error && <Notice>{errorMessage(update.error)}</Notice>}
        {saved && (
          <Notice tone="ok">
            Cambios guardados. Los celulares los reciben en su próxima
            sincronización.
          </Notice>
        )}
        <Button
          type="submit"
          busy={update.isPending}
          disabled={!name.trim() || !minimumValid}
        >
          Guardar cambios
        </Button>
      </form>
    </Card>
  );
}

function PresentationModal({
  product,
  target,
  onClose,
}: {
  product: ProductView;
  target: PresentationView | "new" | null;
  onClose: () => void;
}) {
  const editing = target && target !== "new" ? target : null;
  return (
    <Modal
      open={!!target}
      title={editing ? `Editar ${editing.name}` : "Nueva presentación"}
      onClose={onClose}
    >
      {target && (
        <PresentationForm
          key={editing?.id ?? "new"}
          product={product}
          editing={editing}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function PresentationForm({
  product,
  editing,
  onClose,
}: {
  product: ProductView;
  editing: PresentationView | null;
  onClose: () => void;
}) {
  const refresh = useRefreshProduct();
  const add = useCatalogAddPresentation();
  const update = useCatalogUpdatePresentation();
  const [code, setCode] = useState(editing?.code ?? "");
  const [name, setName] = useState(editing?.name ?? "");
  const [factor, setFactor] = useState(
    editing ? dec(editing.factorToBase).toString() : "",
  );
  const [price, setPrice] = useState(editing?.salePrice ?? "");
  const [sale, setSale] = useState(editing?.saleEnabled ?? true);
  const [purchase, setPurchase] = useState(editing?.purchaseEnabled ?? true);
  const [active, setActive] = useState(editing?.active ?? true);

  const parsedPrice = price ? parseAmount(price) : null;
  const factorValid =
    /^\d+(\.\d+)?$/.test(factor) && dec(factor).greaterThan(0);
  const codeValid = /^[A-Za-z0-9_-]+$/.test(code);
  const valid =
    codeValid && name.trim() && factorValid && (!sale || parsedPrice);
  const mutation = editing ? update : add;
  const unit = product.baseUnit?.abbreviation ?? "";

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        const data = {
          code: code.trim(),
          name: name.trim(),
          factorToBase: factor,
          saleEnabled: sale,
          purchaseEnabled: purchase,
          salePrice: sale ? parsedPrice! : undefined,
          active,
        };
        const done = { onSuccess: async () => (await refresh(), onClose()) };
        if (editing)
          update.mutate(
            { id: product.id!, presentationId: editing.id!, data },
            done,
          );
        else add.mutate({ id: product.id!, data }, done);
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Nombre" htmlFor="pr-name" hint="Por ejemplo: Docena">
          <input
            id="pr-name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
            autoFocus
          />
        </Field>
        <Field
          label="Código"
          htmlFor="pr-code"
          hint="Por ejemplo: DOC"
          error={code && !codeValid ? "Solo letras, números, - y _" : undefined}
        >
          <input
            id="pr-code"
            maxLength={40}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className={inputClass}
          />
        </Field>
        <Field
          label={`Equivale a (${unit})`}
          htmlFor="pr-factor"
          hint={
            editing?.base
              ? "La presentación base siempre vale 1."
              : "Una docena = 12"
          }
          error={factor && !factorValid ? "Cantidad mayor que cero" : undefined}
        >
          <input
            id="pr-factor"
            inputMode="decimal"
            value={factor}
            onChange={(e) => setFactor(e.target.value)}
            className={inputClass}
            disabled={!!editing?.base}
          />
        </Field>
        <Field
          label="Precio de venta"
          htmlFor="pr-price"
          error={
            sale && price && !parsedPrice ? "Importe no válido" : undefined
          }
        >
          <input
            id="pr-price"
            inputMode="decimal"
            placeholder="$0.00"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            className={cx(inputClass, "tabular")}
            disabled={!sale}
          />
        </Field>
      </div>
      {sale && parsedPrice && factorValid && dec(factor).greaterThan(1) && (
        <p className="m-0 text-[13px] text-muted">
          Sale a {money(dec(parsedPrice).div(dec(factor)).toFixed(2))} por{" "}
          {unit}.
        </p>
      )}
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {(
          [
            ["Se vende", sale, setSale],
            ["Se compra", purchase, setPurchase],
            ["Activa", active, setActive],
          ] as const
        ).map(([label, value, setter]) => (
          <label key={label} className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={value}
              onChange={(e) => setter(e.target.checked)}
              className="size-4 accent-[var(--color-pine)]"
            />
            {label}
          </label>
        ))}
      </div>
      {!!mutation.error && <Notice>{errorMessage(mutation.error)}</Notice>}
      <Button type="submit" busy={mutation.isPending} disabled={!valid}>
        {editing ? "Guardar presentación" : "Agregar presentación"}
      </Button>
    </form>
  );
}
