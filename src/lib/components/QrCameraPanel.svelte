<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { ScanLine, RefreshCw, AlertTriangle, Camera, Check, Clock, ExternalLink } from 'lucide-svelte';
    import Button from './Button.svelte';
    import { parseQrToken } from '../utils/qrAccess';
    import type { QrScanFeedback } from '../utils/qrAccess';
    import { decodeQrFromVideo } from '../utils/qrImage';

    type Props = {
        /** Pausa la lectura (p. ej. mientras hay otro modal abierto) sin apagar la cámara. */
        paused?: boolean;
        /** Token recibido por URL para procesarlo automáticamente al abrir el módulo. */
        initialToken?: string | null;
        /** Procesa y registra el acceso; devuelve la retroalimentación visual. */
        onDetected: (token: string) => Promise<QrScanFeedback>;
    };

    let { paused = false, initialToken = null, onDetected }: Props = $props();

    let videoEl = $state<HTMLVideoElement | null>(null);
    let stream: MediaStream | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    let feedbackTimer: ReturnType<typeof setTimeout> | null = null;
    let loopActive = false;
    let decoding = false;
    let destroyed = false;
    let suppressedRaw: string | null = null;
    let lastInitialToken: string | null = null;

    let cameraReady = $state(false);
    let cameraError = $state('');
    let processing = $state(false);
    let feedback = $state<QrScanFeedback | null>(null);

    let containerClass = $derived.by(() => {
        if (feedback?.source === 'external') {
            return 'border-violet-400 bg-violet-50 ring-2 ring-violet-300 qr-flash-external';
        }
        if (feedback?.status === 'success') {
            return 'border-emerald-400 bg-emerald-50 ring-2 ring-emerald-300 qr-flash-success';
        }
        if (feedback?.status === 'cooldown') {
            return 'border-amber-400 bg-amber-50 ring-2 ring-amber-300 qr-flash-warn';
        }
        if (feedback?.status === 'error' || feedback?.status === 'invalid') {
            return 'border-rose-400 bg-rose-50 ring-2 ring-rose-300 qr-flash-error';
        }
        if (processing) {
            return 'border-blue-400 bg-blue-50 ring-2 ring-blue-200';
        }
        return 'border-slate-200 bg-white';
    });

    let statusText = $derived.by(() => {
        if (!cameraReady && !processing && !feedback) {
            return cameraError ? 'No se pudo iniciar la cámara' : 'Activando cámara...';
        }
        if (paused) return 'Lectura en pausa — cierra el otro panel para continuar';
        if (processing) return 'Validando QR...';
        if (feedback) return feedback.title;
        return 'Apunta el código QR dentro del marco';
    });

    function clearScanTimer() {
        if (scanTimer) {
            clearTimeout(scanTimer);
            scanTimer = null;
        }
    }

    function clearFeedbackTimer() {
        if (feedbackTimer) {
            clearTimeout(feedbackTimer);
            feedbackTimer = null;
        }
    }

    function stopLoop() {
        loopActive = false;
        clearScanTimer();
    }

    function stopCamera() {
        stopLoop();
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

    function showFeedback(result: QrScanFeedback, duration: number = 4000) {
        feedback = result;
        clearFeedbackTimer();
        feedbackTimer = setTimeout(() => {
            feedbackTimer = null;
            if (!destroyed) feedback = null;
        }, duration);
    }

    async function handleRaw(raw: string) {
        if (processing || destroyed) return;
        const token = parseQrToken(raw);
        if (!token) {
            showFeedback(
                {
                    status: 'invalid',
                    title: 'QR no válido',
                    message: 'El código escaneado no corresponde a un QR de acceso temporal.',
                },
                3500,
            );
            return;
        }

        processing = true;
        feedback = null;
        clearFeedbackTimer();
        try {
            const result = await onDetected(token);
            if (!destroyed) {
                showFeedback(result, result.status === 'success' ? 4500 : 4000);
            }
        } catch {
            if (!destroyed) {
                showFeedback(
                    {
                        status: 'error',
                        title: 'Error al procesar',
                        message: 'No se pudo procesar el código QR. Intenta de nuevo.',
                    },
                    4000,
                );
            }
        } finally {
            processing = false;
        }
    }

    async function startCamera() {
        stopCamera();
        cameraError = '';
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            cameraError = 'Este navegador no permite usar la cámara. Verifica que la app esté en HTTPS.';
            return;
        }
        try {
            const mediaStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: 'environment' } },
                audio: false,
            });
            if (destroyed || !videoEl) {
                mediaStream.getTracks().forEach((t) => t.stop());
                return;
            }
            stream = mediaStream;
            videoEl.srcObject = stream;
            await videoEl.play();
            cameraReady = true;
        } catch (error: any) {
            stopCamera();
            if (error?.name === 'NotAllowedError') {
                cameraError = 'Permiso de cámara denegado. Habilita la cámara en el navegador para escanear.';
            } else if (error?.name === 'NotFoundError') {
                cameraError = 'No se encontró una cámara disponible.';
            } else {
                cameraError =
                    'No se pudo iniciar la cámara. Verifica que la app esté en HTTPS y que tengas permiso.';
            }
        }
    }

    function scheduleScan(delay: number = 250) {
        if (!loopActive || destroyed) return;
        clearScanTimer();
        scanTimer = setTimeout(async () => {
            if (!loopActive || destroyed || paused || processing || feedback) return;
            if (!videoEl || videoEl.readyState < 2) {
                scheduleScan(250);
                return;
            }
            if (decoding) {
                scheduleScan(150);
                return;
            }
            decoding = true;
            try {
                const raw = await decodeQrFromVideo(videoEl);
                if (!loopActive || destroyed) return;
                if (!raw) {
                    suppressedRaw = null;
                } else if (raw !== suppressedRaw) {
                    suppressedRaw = raw;
                    loopActive = false;
                    clearScanTimer();
                    void handleRaw(raw);
                    return;
                }
            } catch {
                // frame inválido: seguir intentando
            } finally {
                decoding = false;
            }
            if (loopActive && !destroyed && !paused && !processing && !feedback) {
                scheduleScan(250);
            }
        }, delay);
    }

    $effect(() => {
        if (paused || feedback || processing) {
            stopLoop();
        } else if (cameraReady && !destroyed) {
            loopActive = true;
            scheduleScan(300);
        }
    });

    $effect(() => {
        if (initialToken && initialToken !== lastInitialToken) {
            lastInitialToken = initialToken;
            suppressedRaw = initialToken;
            void handleRaw(initialToken);
        }
    });

    onMount(() => {
        void startCamera();
    });

    onDestroy(() => {
        destroyed = true;
        clearFeedbackTimer();
        stopCamera();
    });
</script>

{#snippet dataField(label: string, value: string | null | undefined)}
    <div class="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 min-h-[54px]">
        <p class="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
        <p class="text-sm font-semibold break-words {value ? 'text-slate-900' : 'text-slate-300'}">
            {value || '—'}
        </p>
    </div>
{/snippet}

<div class="rounded-2xl border-2 shadow-sm p-4 space-y-3 transition-colors duration-300 {containerClass}">
    <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-slate-700">
            <div class="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                <ScanLine size={18} />
            </div>
            <div>
                <p class="text-sm font-bold">Escáner QR</p>
                <p class="text-[11px] text-slate-500" aria-live="polite">{statusText}</p>
            </div>
        </div>
        {#if cameraError}
            <Button variant="soft-blue" size="sm" onclick={startCamera}>
                <RefreshCw size={14} class="mr-1.5" /> Reintentar cámara
            </Button>
        {/if}
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
        <div
            class="relative w-full rounded-xl overflow-hidden bg-slate-900 aspect-[4/3] max-h-[400px] flex items-center justify-center"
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
                    {#if cameraError}
                        <AlertTriangle size={28} class="text-amber-300" />
                        <span class="text-xs max-w-xs">{cameraError}</span>
                    {:else}
                        <Camera size={30} />
                        <span class="text-xs">Preparando cámara...</span>
                    {/if}
                </div>
            {/if}

            {#if cameraReady && !processing && !feedback}
                <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div
                        class="w-[74%] max-w-[330px] aspect-square rounded-2xl border-[3px] border-white/85 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]"
                    >
                        <div class="w-full h-0.5 bg-emerald-400/90 mt-[45%] animate-pulse"></div>
                    </div>
                </div>
            {/if}

            {#if processing}
                <div
                    class="absolute inset-x-0 bottom-0 bg-slate-900/80 text-white p-3 flex items-center gap-2 text-xs backdrop-blur"
                >
                    <RefreshCw class="animate-spin" size={16} />
                    Validando QR y generando registro...
                </div>
            {/if}
        </div>

        <div
            class="rounded-xl border border-slate-200 bg-white/85 p-4 flex flex-col gap-3"
            aria-live="assertive"
        >
            {#if feedback?.source === 'external'}
                <div class="flex flex-wrap items-center gap-2">
                    <span
                        class="inline-flex items-center gap-1 rounded-full border border-violet-300 bg-violet-100 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-violet-700"
                    >
                        <ExternalLink size={12} /> QR externo · Mi Oficina
                    </span>
                    <span class="text-[10px] font-semibold text-violet-600">
                        Solo lectura · No genera registro en Nexa
                    </span>
                </div>
            {:else if feedback && !feedback.source}
                <div class="flex flex-wrap items-center gap-2">
                    <span
                        class="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-600"
                    >
                        QR no reconocido
                    </span>
                </div>
            {:else}
                <div class="flex flex-wrap items-center gap-2">
                    <span
                        class="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-indigo-700"
                    >
                        <ScanLine size={12} /> QR temporal Nexa
                    </span>
                    <span class="text-[10px] font-semibold text-indigo-600">
                        Registro de acceso temporal
                    </span>
                </div>
            {/if}

            {#if feedback}
                <div
                    class="flex items-start gap-2 rounded-lg border p-3 {feedback.status === 'success' ||
                    feedback.status === 'accepted'
                        ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                        : feedback.status === 'cooldown'
                          ? 'border-amber-200 bg-amber-100 text-amber-800'
                          : 'border-rose-200 bg-rose-100 text-rose-800'}"
                >
                    <div class="mt-0.5 shrink-0">
                        {#if feedback.status === 'success' || feedback.status === 'accepted'}
                            <Check size={18} strokeWidth={3} />
                        {:else if feedback.status === 'cooldown'}
                            <Clock size={18} />
                        {:else}
                            <AlertTriangle size={18} />
                        {/if}
                    </div>
                    <div class="min-w-0">
                        <p class="text-sm font-bold leading-tight">{feedback.title}</p>
                        {#if feedback.message}
                            <p class="text-[11px] leading-snug opacity-90">{feedback.message}</p>
                        {/if}
                    </div>
                </div>
            {:else if processing}
                <div
                    class="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-100 p-3 text-sm text-blue-800"
                >
                    <RefreshCw class="animate-spin shrink-0" size={16} />
                    <div>
                        <p class="font-bold leading-tight">Validando QR...</p>
                        <p class="text-[11px] opacity-90">
                            Espera un momento mientras se procesa la lectura.
                        </p>
                    </div>
                </div>
            {:else}
                <div class="flex items-center gap-2 text-xs text-slate-500">
                    <ScanLine size={15} />
                    Los datos de la persona aparecerán aquí al leer el QR.
                </div>
            {/if}

            {#if feedback?.source === 'external'}
                <div class="grid grid-cols-2 gap-2">
                    <div class="col-span-2">
                        {@render dataField('Visitante', feedback.visit?.visitorName)}
                    </div>
                    {@render dataField('Entidad', feedback.visit?.entity)}
                    {@render dataField('Motivo', feedback.visit?.reason)}
                    {@render dataField('Ubicación', feedback.visit?.location)}
                    {@render dataField('Piso', feedback.visit?.floor)}
                    {@render dataField('Fecha', feedback.visit?.date)}
                    {@render dataField('Hora', feedback.visit?.time)}
                    {@render dataField('Folio', feedback.visit?.folio)}
                    {@render dataField(
                        'Acompañantes',
                        feedback.visit?.companions != null ? String(feedback.visit.companions) : null,
                    )}
                    {@render dataField('Registra', feedback.visit?.registeredBy)}
                </div>
            {:else}
                <div class="grid grid-cols-2 gap-2">
                    <div class="col-span-2">
                        {@render dataField('Persona', feedback?.fields?.personName)}
                    </div>
                    {@render dataField(
                        'No. Empleado',
                        feedback?.fields?.employeeNo ? `# ${feedback.fields.employeeNo}` : null,
                    )}
                    {@render dataField('Dependencia', feedback?.fields?.dependency)}
                    {@render dataField('Edificio', feedback?.fields?.building)}
                    {@render dataField('Piso', feedback?.fields?.floor)}
                    {@render dataField('Motivo', feedback?.fields?.reason)}
                    {@render dataField('Medio de acceso', feedback?.fields?.mediaName)}
                    {@render dataField('Estatus tarjeta', feedback?.fields?.cardStatusLabel)}
                </div>
            {/if}
        </div>
    </div>
</div>

<style>
    @keyframes qrFlashSuccess {
        0%,
        100% {
            box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
        }
        50% {
            box-shadow: 0 0 0 10px rgba(16, 185, 129, 0.35);
        }
    }
    @keyframes qrFlashWarn {
        0%,
        100% {
            box-shadow: 0 0 0 0 rgba(245, 158, 11, 0);
        }
        50% {
            box-shadow: 0 0 0 10px rgba(245, 158, 11, 0.35);
        }
    }
    @keyframes qrFlashError {
        0%,
        100% {
            box-shadow: 0 0 0 0 rgba(244, 63, 94, 0);
        }
        50% {
            box-shadow: 0 0 0 10px rgba(244, 63, 94, 0.35);
        }
    }
    @keyframes qrFlashExternal {
        0%,
        100% {
            box-shadow: 0 0 0 0 rgba(139, 92, 246, 0);
        }
        50% {
            box-shadow: 0 0 0 10px rgba(139, 92, 246, 0.35);
        }
    }
    .qr-flash-success {
        animation: qrFlashSuccess 0.9s ease-in-out 2;
    }
    .qr-flash-external {
        animation: qrFlashExternal 0.9s ease-in-out 2;
    }
    .qr-flash-warn {
        animation: qrFlashWarn 0.9s ease-in-out 2;
    }
    .qr-flash-error {
        animation: qrFlashError 0.9s ease-in-out 2;
    }
</style>
