<script lang="ts">
    import { tick } from 'svelte';
    import Modal from '../Modal.svelte';
    import Button from '../Button.svelte';
    import Input from '../Input.svelte';
    import Badge from '../Badge.svelte';
    import { ScanLine, Check, X, RefreshCw, AlertTriangle, QrCode } from 'lucide-svelte';
    import { toast } from 'svelte-sonner';

    import { temporaryAccessQrService, type QrScanResolution } from '../../services/temporaryAccessQr';
    import { detectCardlessCardStatus, cardlessStatusPresentation } from '../../utils/cardlessStatus';
    import { parseQrToken } from '../../utils/qrAccess';
    import { decodeQrFromVideo } from '../../utils/qrImage';
    import { moduleState } from '../../stores';

    type Props = {
        isOpen: boolean;
        /** Token opcional cuando la app se abre desde el enlace del QR. */
        initialToken?: string | null;
        onCreated?: () => void;
    };

    let { isOpen = $bindable(), initialToken = null, onCreated }: Props = $props();

    let videoEl = $state<HTMLVideoElement | null>(null);
    let stream: MediaStream | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    let loopActive = false;
    let wasOpen = false;

    let tokenInput = $state('');
    let busy = $state(false);
    let isCreating = $state(false);
    let resolution = $state<QrScanResolution | null>(null);
    let errorMessage = $state('');
    let cameraError = $state('');
    let cameraReady = $state(false);

    let moduleKeys = $derived(moduleState.moduleMediaKeys('registro_sin_tarjeta'));
    let cardStatus = $derived.by(() => {
        if (!resolution?.person) return null;
        return detectCardlessCardStatus(resolution.person.cards, moduleKeys);
    });
    let cardStatusInfo = $derived(cardStatus ? cardlessStatusPresentation(cardStatus) : null);

    function stopCamera() {
        loopActive = false;
        if (scanTimer) {
            clearTimeout(scanTimer);
            scanTimer = null;
        }
        if (stream) {
            stream.getTracks().forEach((t) => t.stop());
            stream = null;
        }
        if (videoEl) {
            try {
                videoEl.srcObject = null;
            } catch {
                // ignore
            }
        }
        cameraReady = false;
    }

    function resetState() {
        stopCamera();
        tokenInput = '';
        busy = false;
        isCreating = false;
        resolution = null;
        errorMessage = '';
        cameraError = '';
    }

    async function startCamera() {
        stopCamera();
        cameraError = '';
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            cameraError =
                'Este navegador no permite usar la cámara. Puedes pegar el código del QR manualmente.';
            return;
        }
        await tick();
        if (!videoEl) return;
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
            });
            videoEl.srcObject = stream;
            await videoEl.play();
            cameraReady = true;
            loopActive = true;
            scheduleScan();
        } catch (error: any) {
            stopCamera();
            if (error?.name === 'NotAllowedError') {
                cameraError =
                    'Permiso de cámara denegado. Habilita la cámara en el navegador o pega el código manualmente.';
            } else if (error?.name === 'NotFoundError') {
                cameraError = 'No se encontró una cámara disponible. Puedes pegar el código manualmente.';
            } else {
                cameraError =
                    'No se pudo iniciar la cámara. Verifica que la app esté en HTTPS y que tengas permiso.';
            }
        }
    }

    function scheduleScan() {
        if (!loopActive) return;
        scanTimer = setTimeout(async () => {
            if (!loopActive || resolution || busy) return;
            try {
                if (videoEl && videoEl.readyState >= 2) {
                    const raw = await decodeQrFromVideo(videoEl);
                    if (raw && loopActive) {
                        const token = parseQrToken(raw);
                        if (token) {
                            stopCamera();
                            await handleToken(token);
                            return;
                        }
                    }
                }
            } catch {
                // frame inválido: seguir intentando
            }
            scheduleScan();
        }, 250);
    }

    async function handleToken(raw: string) {
        const token = parseQrToken(raw || '');
        if (!token) {
            errorMessage = 'El código leído no corresponde a un QR de acceso temporal válido.';
            return;
        }
        stopCamera();
        busy = true;
        errorMessage = '';
        resolution = null;
        try {
            const found = await temporaryAccessQrService.resolveToken(token);
            if (!found) {
                errorMessage = 'No se encontró un QR temporal con ese código.';
                return;
            }
            resolution = found;
        } finally {
            busy = false;
        }
    }

    function handleManualSubmit(event: SubmitEvent) {
        event.preventDefault();
        void handleToken(tokenInput);
    }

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

    function scanAnother() {
        resolution = null;
        errorMessage = '';
        tokenInput = '';
        void startCamera();
    }

    async function onOpen() {
        resetState();
        if (initialToken) {
            await handleToken(initialToken);
        } else {
            await startCamera();
        }
    }

    $effect(() => {
        if (isOpen && !wasOpen) {
            wasOpen = true;
            void onOpen();
        } else if (!isOpen && wasOpen) {
            wasOpen = false;
            resetState();
        }
    });

    $effect(() => {
        return () => stopCamera();
    });

    function blockMessage(reason: string | null): string {
        if (reason === 'revoked') {
            return 'Este QR temporal fue revocado y ya no puede utilizarse para registrar accesos.';
        }
        if (reason === 'person_inactive') {
            return 'La persona está inactiva o bloqueada; no se puede registrar el acceso.';
        }
        return '';
    }
</script>

<Modal
    bind:isOpen
    title="Escanear QR de acceso temporal"
    description="Escanea el QR presentado por la persona para registrar su acceso en Sin Tarjeta."
    size="lg"
    onclose={stopCamera}
>
    <div class="space-y-4">
        {#if errorMessage}
            <div
                class="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"
            >
                <AlertTriangle size={18} class="shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
            </div>
        {/if}

        {#if resolution}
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
                        <Badge variant={qr.status === 'active' ? 'emerald' : 'rose'}>
                            {qr.status === 'active' ? 'QR vigente' : 'QR revocado'}
                        </Badge>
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
                    <Button variant="ghost" onclick={scanAnother} disabled={isCreating}>
                        <RefreshCw size={16} class="mr-2" /> Escanear otro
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
        {:else}
            <div class="space-y-3">
                <div
                    class="relative rounded-xl overflow-hidden bg-slate-900 aspect-square max-h-[360px] mx-auto w-full max-w-[360px] flex items-center justify-center"
                >
                    <video
                        bind:this={videoEl}
                        class="w-full h-full object-cover {cameraReady ? '' : 'hidden'}"
                        playsinline
                        muted
                        autoplay
                    ></video>
                    {#if !cameraReady}
                        <div class="flex flex-col items-center gap-2 text-slate-300 p-6 text-center">
                            <ScanLine size={38} />
                            <span class="text-xs">Preparando cámara...</span>
                        </div>
                    {/if}
                    {#if cameraReady}
                        <div
                            class="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/70 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]"
                        ></div>
                    {/if}
                </div>

                {#if cameraError}
                    <div
                        class="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
                    >
                        <AlertTriangle size={16} class="shrink-0 mt-0.5" />
                        <span>{cameraError}</span>
                    </div>
                {/if}

                {#if busy}
                    <div class="flex items-center justify-center gap-2 text-sm text-slate-500">
                        <RefreshCw class="animate-spin" size={16} /> Validando QR...
                    </div>
                {:else}
                    <form class="flex items-end gap-2" onsubmit={handleManualSubmit}>
                        <div class="flex-1">
                            <label
                                class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1"
                                for="qr-manual-token"
                            >
                                O pega el enlace / código del QR
                            </label>
                            <Input
                                id="qr-manual-token"
                                bind:value={tokenInput}
                                placeholder="Pega aquí el código o enlace..."
                                class="h-10 text-xs"
                            />
                        </div>
                        <Button type="submit" variant="soft-blue" disabled={!tokenInput.trim()}>
                            <QrCode size={16} class="mr-1.5" /> Validar
                        </Button>
                    </form>
                {/if}
            </div>
        {/if}
    </div>

    {#snippet footer()}
        <Button variant="ghost" onclick={() => (isOpen = false)}>
            <X size={18} class="mr-2" /> Cerrar
        </Button>
    {/snippet}
</Modal>
