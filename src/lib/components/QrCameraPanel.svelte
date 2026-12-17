<script lang="ts">
    import { onMount, onDestroy } from 'svelte';
    import { ScanLine, RefreshCw, AlertTriangle, Camera, QrCode } from 'lucide-svelte';
    import Button from './Button.svelte';
    import Input from './Input.svelte';
    import { parseQrToken } from '../utils/qrAccess';
    import { decodeQrFromVideo } from '../utils/qrImage';

    type Props = {
        /** Pausa la lectura (p. ej. mientras hay un modal abierto) sin apagar la cámara. */
        paused?: boolean;
        /** Se dispara con el token del primer QR válido detectado. */
        onDetected: (token: string) => void;
    };

    let { paused = false, onDetected }: Props = $props();

    let videoEl = $state<HTMLVideoElement | null>(null);
    let stream: MediaStream | null = null;
    let scanTimer: ReturnType<typeof setTimeout> | null = null;
    let loopActive = false;
    let decoding = false;
    let destroyed = false;
    let suppressedToken: string | null = null;

    let cameraReady = $state(false);
    let cameraError = $state('');
    let tokenInput = $state('');
    let manualError = $state('');

    function clearScanTimer() {
        if (scanTimer) {
            clearTimeout(scanTimer);
            scanTimer = null;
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

    async function startCamera() {
        stopCamera();
        cameraError = '';
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
            cameraError =
                'Este navegador no permite usar la cámara. Puedes pegar el código del QR manualmente.';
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
            if (!paused) {
                loopActive = true;
                scheduleScan(250);
            }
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

    function scheduleScan(delay: number = 250) {
        if (!loopActive || destroyed) return;
        clearScanTimer();
        scanTimer = setTimeout(async () => {
            if (!loopActive || destroyed || paused) return;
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
                    suppressedToken = null;
                } else {
                    const token = parseQrToken(raw);
                    if (token && token !== suppressedToken) {
                        suppressedToken = token;
                        loopActive = false;
                        clearScanTimer();
                        onDetected(token);
                        return;
                    }
                }
            } catch {
                // frame inválido: seguir intentando
            } finally {
                decoding = false;
            }
            if (loopActive && !destroyed && !paused) scheduleScan(250);
        }, delay);
    }

    function handleManualSubmit(event: SubmitEvent) {
        event.preventDefault();
        manualError = '';
        const token = parseQrToken(tokenInput);
        if (!token) {
            manualError = 'El código o enlace no corresponde a un QR válido.';
            return;
        }
        suppressedToken = token;
        tokenInput = '';
        loopActive = false;
        clearScanTimer();
        onDetected(token);
    }

    $effect(() => {
        if (paused) {
            stopLoop();
        } else if (cameraReady && !destroyed) {
            loopActive = true;
            scheduleScan(300);
        }
    });

    onMount(() => {
        void startCamera();
    });

    onDestroy(() => {
        destroyed = true;
        stopCamera();
    });
</script>

<div class="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-slate-700">
            <div class="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
                <ScanLine size={18} />
            </div>
            <div>
                <p class="text-sm font-bold">Escáner QR</p>
                <p class="text-[11px] text-slate-500">
                    {cameraReady
                        ? paused
                            ? 'Lectura en pausa — termina la confirmación'
                            : 'Apunta el código QR dentro del marco'
                        : 'Activando cámara...'}
                </p>
            </div>
        </div>
        {#if cameraError}
            <Button variant="soft-blue" size="sm" onclick={startCamera}>
                <RefreshCw size={14} class="mr-1.5" /> Reintentar cámara
            </Button>
        {/if}
    </div>

    <div
        class="relative mx-auto w-full max-w-md rounded-xl overflow-hidden bg-slate-900 aspect-video flex items-center justify-center"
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

        {#if cameraReady}
            <div class="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                    class="w-[58%] max-w-[220px] aspect-square rounded-2xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]"
                >
                    <div class="w-full h-0.5 bg-emerald-400/90 mt-[45%] animate-pulse"></div>
                </div>
            </div>
        {/if}
    </div>

    <form class="flex flex-col sm:flex-row sm:items-end gap-2" onsubmit={handleManualSubmit}>
        <div class="flex-1">
            <label
                class="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1"
                for="qr-panel-manual-token"
            >
                O pega el enlace / código del QR
            </label>
            <Input
                id="qr-panel-manual-token"
                bind:value={tokenInput}
                placeholder="Pega aquí el código o enlace..."
                class="h-10 text-xs"
            />
            {#if manualError}
                <p class="text-[11px] text-rose-600 mt-1">{manualError}</p>
            {/if}
        </div>
        <Button type="submit" variant="soft-blue" disabled={!tokenInput.trim()}>
            <QrCode size={16} class="mr-1.5" /> Validar
        </Button>
    </form>
</div>
