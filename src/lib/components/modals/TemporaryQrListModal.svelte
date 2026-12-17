<script lang="ts">
    import Modal from '../Modal.svelte';
    import Button from '../Button.svelte';
    import Badge from '../Badge.svelte';
    import { Ban, RefreshCw, X } from 'lucide-svelte';
    import { toast } from 'svelte-sonner';

    import { temporaryAccessQrService } from '../../services/temporaryAccessQr';
    import { confirm } from '../../utils/confirmModal.svelte';
    import { networkStore } from '../../stores/network.svelte';
    import type { TemporaryAccessQr } from '../../types';

    type Props = {
        isOpen: boolean;
        onChanged?: () => void;
    };

    let { isOpen = $bindable(), onChanged }: Props = $props();

    let qrs = $state<TemporaryAccessQr[]>([]);
    let isLoading = $state(false);
    let wasOpen = false;

    async function load() {
        isLoading = true;
        try {
            qrs = await temporaryAccessQrService.fetchAll();
        } finally {
            isLoading = false;
        }
    }

    $effect(() => {
        if (isOpen && !wasOpen) {
            wasOpen = true;
            void load();
        } else if (!isOpen && wasOpen) {
            wasOpen = false;
        }
    });

    function handleRevoke(qr: TemporaryAccessQr) {
        confirm.open({
            title: 'Revocar QR temporal',
            description: `¿Revocar el QR de ${qr.personName || 'la persona'}? El código dejará de ser válido para registrar accesos.`,
            variant: 'danger',
            confirmText: 'Revocar',
            onConfirm: async () => {
                const updated = await temporaryAccessQrService.revoke(qr);
                if (!updated) return;
                toast.success('QR temporal revocado');
                await load();
                onChanged?.();
            },
        });
    }

    function reasonLabel(reason: string | null): string {
        if (reason === 'card_assigned') return 'Tarjeta asignada/reemplazada';
        if (reason === 'person_inactive') return 'Persona inactiva';
        if (reason === 'manual') return 'Manual';
        return reason || '';
    }
</script>

<Modal
    bind:isOpen
    title="QR temporales"
    description="Consulta los QR de acceso temporal y revoca los que ya no deban utilizarse."
    size="lg"
>
    <div class="space-y-3">
        {#if isLoading}
            <div class="py-8 text-center text-slate-400">
                <RefreshCw class="animate-spin inline" size={22} />
            </div>
        {:else if qrs.length === 0}
            <div
                class="rounded-xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400"
            >
                No hay QRs temporales generados.
            </div>
        {:else}
            <div class="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                {#each qrs as qr (qr.id)}
                    <div
                        class="rounded-xl border border-slate-200 bg-white p-3 flex flex-wrap items-center justify-between gap-3"
                    >
                        <div class="min-w-0">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="text-sm font-bold text-slate-900 truncate">
                                    {qr.personName || 'Persona'}
                                </span>
                                {#if qr.employeeNo}
                                    <span class="text-xs text-slate-500"># {qr.employeeNo}</span>
                                {/if}
                                <Badge variant={qr.status === 'active' ? 'emerald' : 'rose'}>
                                    {qr.status === 'active' ? 'Vigente' : 'Revocado'}
                                </Badge>
                            </div>
                            <p class="text-xs text-slate-600 mt-1">
                                {qr.mediaTypeName || 'Medio'} · {qr.reason}
                            </p>
                            <p class="text-[11px] text-slate-400 mt-0.5">
                                Generado {new Date(qr.created_at).toLocaleString('es-MX')}
                                {#if qr.status === 'revoked' && qr.revoked_at}
                                    · Revocado {new Date(qr.revoked_at).toLocaleString('es-MX')}
                                    ({reasonLabel(qr.revoked_reason)})
                                {/if}
                            </p>
                        </div>
                        {#if qr.status === 'active'}
                            <Button
                                variant="soft-rose"
                                size="sm"
                                disabled={!networkStore.isOnline}
                                onclick={() => handleRevoke(qr)}
                            >
                                <Ban size={15} class="mr-1.5" /> Revocar
                            </Button>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </div>

    {#snippet footer()}
        <Button variant="ghost" onclick={() => (isOpen = false)}>
            <X size={18} class="mr-2" /> Cerrar
        </Button>
    {/snippet}
</Modal>
