<script lang="ts">
    import Modal from '../Modal.svelte';
    import Button from '../Button.svelte';
    import Badge from '../Badge.svelte';
    import { Check, X, RefreshCw, AlertTriangle } from 'lucide-svelte';
    import { toast } from 'svelte-sonner';

    import { temporaryAccessQrService, type QrScanResolution } from '../../services/temporaryAccessQr';
    import { detectCardlessCardStatus, cardlessStatusPresentation } from '../../utils/cardlessStatus';
    import { parseQrToken } from '../../utils/qrAccess';
    import { moduleState } from '../../stores';

    type Props = {
        isOpen: boolean;
        /** Token del QR detectado o recibido por URL. */
        initialToken?: string | null;
        onCreated?: () => void;
    };

    let { isOpen = $bindable(), initialToken = null, onCreated }: Props = $props();

    let resolvedToken: string | null = null;
    let busy = $state(false);
    let isCreating = $state(false);
    let resolution = $state<QrScanResolution | null>(null);
    let errorMessage = $state('');

    let moduleKeys = $derived(moduleState.moduleMediaKeys('registro_sin_tarjeta'));
    let cardStatus = $derived.by(() => {
        if (!resolution?.person) return null;
        return detectCardlessCardStatus(resolution.person.cards, moduleKeys);
    });
    let cardStatusInfo = $derived(cardStatus ? cardlessStatusPresentation(cardStatus) : null);

    async function resolve(token: string) {
        const clean = parseQrToken(token);
        errorMessage = '';
        resolution = null;
        if (!clean) {
            errorMessage = 'El código leído no corresponde a un QR de acceso temporal válido.';
            return;
        }
        busy = true;
        try {
            const found = await temporaryAccessQrService.resolveToken(clean);
            if (!found) {
                errorMessage = 'No se encontró un QR temporal vigente con ese código.';
                return;
            }
            resolution = found;
        } finally {
            busy = false;
        }
    }

    $effect(() => {
        if (!isOpen) {
            resolvedToken = null;
            resolution = null;
            errorMessage = '';
            busy = false;
            return;
        }
        if (initialToken && resolvedToken !== initialToken) {
            resolvedToken = initialToken;
            void resolve(initialToken);
        }
    });

    async function confirmScan() {
        if (!resolution || resolution.blockReason) return;
        isCreating = true;
        try {
            const registry = await temporaryAccessQrService.createRegistryFromQr(
                resolution.qr,
                resolution.person,
            );
            if (!registry) return;
            toast.success('Registro de acceso temporal creado');
            onCreated?.();
            isOpen = false;
        } finally {
            isCreating = false;
        }
    }

    function blockMessage(reason: string | null): string {
        if (reason === 'person_inactive') {
            return 'La persona está inactiva o bloqueada; no se puede registrar el acceso.';
        }
        return '';
    }
</script>

<Modal
    bind:isOpen
    title="Confirmar registro por QR"
    description="Revisa los datos antes de generar el registro en Sin Tarjeta."
    size="lg"
>
    <div class="space-y-4">
        {#if busy}
            <div class="py-8 flex items-center justify-center gap-2 text-sm text-slate-500">
                <RefreshCw class="animate-spin" size={18} /> Validando QR...
            </div>
        {:else if errorMessage}
            <div
                class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
            >
                <AlertTriangle size={18} class="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
            </div>
        {:else if resolution}
            {@const qr = resolution.qr}
            {@const person = resolution.person}
            {@const blocked = blockMessage(resolution.blockReason)}
            <div class="space-y-4">
                {#if blocked}
                    <div
                        class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
                    >
                        <AlertTriangle size={18} class="shrink-0 mt-0.5" />
                        <span>{blocked}</span>
                    </div>
                {/if}

                <div class="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                    <div class="flex flex-wrap items-start justify-between gap-2">
                        <div>
                            <p class="text-base font-bold text-slate-900">{person.name}</p>
                            <p class="text-xs text-slate-500">
                                # {person.employee_no || '—'} · {person.dependency || '—'}
                            </p>
                        </div>
                        <Badge variant="emerald">QR vigente</Badge>
                    </div>
                    <dl class="grid grid-cols-2 gap-3 text-sm">
                        <div>
                            <dt class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Motivo
                            </dt>
                            <dd class="font-medium text-slate-800">{qr.reason}</dd>
                        </div>
                        <div>
                            <dt class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Medio a sustituir
                            </dt>
                            <dd class="font-medium text-slate-800">
                                {qr.mediaTypeName || 'Medio de acceso'}
                            </dd>
                        </div>
                        <div>
                            <dt class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Ubicación
                            </dt>
                            <dd class="font-medium text-slate-800">
                                {person.building || '—'} · {person.floor || 'Sin piso'}
                            </dd>
                        </div>
                        <div>
                            <dt class="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                                Estatus tarjeta
                            </dt>
                            <dd class="font-medium text-slate-800">
                                {cardStatusInfo?.label || '—'}
                            </dd>
                        </div>
                    </dl>
                </div>

                <div class="flex flex-col sm:flex-row gap-2 sm:justify-end">
                    <Button variant="ghost" onclick={() => (isOpen = false)} disabled={isCreating}>
                        Cancelar
                    </Button>
                    <Button
                        variant="primary"
                        onclick={confirmScan}
                        loading={isCreating}
                        disabled={!!resolution.blockReason}
                    >
                        <Check size={17} class="mr-2" /> Confirmar y registrar
                    </Button>
                </div>
            </div>
        {/if}
    </div>

    {#snippet footer()}
        <Button variant="ghost" onclick={() => (isOpen = false)}>
            <X size={18} class="mr-2" /> Cerrar
        </Button>
    {/snippet}
</Modal>
