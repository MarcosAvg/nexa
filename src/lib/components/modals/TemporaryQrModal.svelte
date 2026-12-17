<script lang="ts">
    import { saveAs } from 'file-saver';
    import Modal from '../Modal.svelte';
    import Button from '../Button.svelte';
    import Select from '../Select.svelte';
    import Badge from '../Badge.svelte';
    import { QrCode as QrIcon, Download, Mail, Ban, RefreshCw, FileText, X } from 'lucide-svelte';
    import { toast } from 'svelte-sonner';

    import { temporaryAccessQrService } from '../../services/temporaryAccessQr';
    import { cardlessRegistryService } from '../../services/cardlessRegistry';
    import { catalogState, moduleState } from '../../stores';
    import {
        detectCardlessCardStatus,
        cardlessStatusPresentation,
        type CardlessCardStatus,
    } from '../../utils/cardlessStatus';
    import { buildQrAppUrl } from '../../utils/qrAccess';
    import { generateQrPngDataUrl, dataUrlToBlob } from '../../utils/qrImage';
    import { handleError } from '../../utils';
    import { confirm } from '../../utils/confirmModal.svelte';
    import { supabase } from '../../supabase';
    import { networkStore } from '../../stores/network.svelte';
    import type { Person, TemporaryAccessQr } from '../../types';

    type Props = {
        isOpen: boolean;
        person: Person | null;
    };

    let { isOpen = $bindable(), person }: Props = $props();

    const reasons = cardlessRegistryService.REASONS;

    let moduleKeys = $derived(moduleState.moduleMediaKeys('registro_sin_tarjeta'));
    let mediaOptions = $derived.by(() => {
        const all = catalogState.mediaTypes.filter((m: any) => m.active !== false);
        if (moduleKeys.length === 0) return all;
        return all.filter((m: any) => moduleKeys.includes(m.key));
    });

    let selectedMediaId = $state('');
    let selectedReason = $state('');
    let isCreating = $state(false);
    let isSending = $state(false);
    let isLoadingQr = $state(false);

    let activeQr = $state<TemporaryAccessQr | null>(null);
    let qrImage = $state('');
    let isGeneratingImage = $state(false);

    let showEmailPrompt = $state(false);
    let tempEmail = $state('');
    let saveEmailPermanently = $state(true);
    let isSavingEmail = $state(false);

    let initializedFor = $state<string | null>(null);

    let cardStatus = $derived.by((): CardlessCardStatus => {
        if (!person) return 'sin_tarjeta';
        return detectCardlessCardStatus(person.cards, moduleKeys);
    });
    let cardStatusInfo = $derived(cardlessStatusPresentation(cardStatus));

    function suggestedReason(status: CardlessCardStatus): string {
        switch (status) {
            case 'sin_tarjeta':
                return 'No se le ha entregado';
            case 'en_proceso':
                return 'Credencial en proceso de emisión';
            case 'pendiente_recoger':
                return 'No se le ha entregado';
            case 'entregada':
                return 'Desmagnetizada / No funciona';
            case 'bloqueada':
                return 'Bloqueada por Seguridad';
            case 'inactiva':
                return 'Desmagnetizada / No funciona';
            default:
                return 'Otro';
        }
    }

    function sanitizeFileNamePart(value: string): string {
        return value.replace(/[\\/:*?"<>|]+/g, '_').trim();
    }

    function personFileBase(): string {
        const name =
            person?.last_name && person?.first_name
                ? `${person.last_name} ${person.first_name}`
                : person?.name || 'Persona';
        const emp = person?.employee_no ? ` - ${person.employee_no}` : '';
        return sanitizeFileNamePart(`QR_Acceso - ${name}${emp}`);
    }

    async function generatePreview(qr: TemporaryAccessQr) {
        qrImage = '';
        isGeneratingImage = true;
        try {
            qrImage = await generateQrPngDataUrl(buildQrAppUrl(qr.token), 512);
        } catch (error) {
            handleError(error, 'Generar imagen QR');
        } finally {
            isGeneratingImage = false;
        }
    }

    async function loadActiveQr() {
        if (!person?.id) return;
        isLoadingQr = true;
        try {
            const list = await temporaryAccessQrService.fetchByPerson(person.id);
            activeQr = list[0] ?? null;
            if (activeQr) await generatePreview(activeQr);
            else qrImage = '';
        } finally {
            isLoadingQr = false;
        }
    }

    async function initForPerson() {
        if (!person) return;
        activeQr = null;
        qrImage = '';
        showEmailPrompt = false;
        tempEmail = person.email || '';
        selectedMediaId = mediaOptions[0]?.id ? String(mediaOptions[0].id) : '';
        selectedReason = suggestedReason(cardStatus);
        await loadActiveQr();
    }

    $effect(() => {
        if (isOpen && person?.id) {
            if (initializedFor !== person.id) {
                initializedFor = person.id;
                void initForPerson();
            }
        } else if (!isOpen) {
            initializedFor = null;
        }
    });

    async function handleGenerate() {
        if (!person || activeQr) return;
        if (!networkStore.isOnline) {
            toast.error('Sin conexión a internet');
            return;
        }
        if (!selectedMediaId) {
            toast.error('Selecciona el medio de acceso a sustituir');
            return;
        }
        if (!selectedReason) {
            toast.error('Selecciona un motivo');
            return;
        }
        isCreating = true;
        try {
            const created = await temporaryAccessQrService.create({
                person_id: person.id,
                media_type_id: selectedMediaId,
                reason: selectedReason,
            });
            if (!created) return;
            activeQr = created;
            await generatePreview(created);
            toast.success('QR temporal generado');
        } finally {
            isCreating = false;
        }
    }

    function handleRevoke() {
        if (!activeQr) return;
        const qr = activeQr;
        confirm.open({
            title: 'Revocar QR temporal',
            description: `¿Revocar y eliminar el QR de ${person?.name || 'la persona'}? El código dejará de ser válido y podrás generar uno nuevo.`,
            variant: 'danger',
            confirmText: 'Revocar',
            onConfirm: async () => {
                const removed = await temporaryAccessQrService.revoke(qr);
                if (!removed) return;
                activeQr = null;
                qrImage = '';
                showEmailPrompt = false;
                toast.success('QR temporal revocado y eliminado');
            },
        });
    }

    function handleDownloadPng() {
        if (!activeQr || !qrImage) return;
        saveAs(dataUrlToBlob(qrImage), `${personFileBase()}.png`);
    }

    async function handleDownloadPdf() {
        if (!activeQr || !qrImage || !person) return;
        try {
            const { generateTemporaryAccessQrPdf } = await import('../../utils/pdfGenerator');
            await generateTemporaryAccessQrPdf(
                {
                    personName: person.name,
                    employeeNo: person.employee_no,
                    reason: activeQr.reason,
                    mediaName: activeQr.mediaTypeName,
                    qrDataUrl: qrImage,
                    token: activeQr.token,
                },
                `${personFileBase()}.pdf`,
            );
            toast.success('PDF descargado');
        } catch (error) {
            handleError(error, 'Generar PDF QR');
        }
    }

    async function handleSendEmail() {
        const email = person?.email || tempEmail;
        if (!email && !showEmailPrompt) {
            showEmailPrompt = true;
            return;
        }
        if (!email && showEmailPrompt) {
            toast.error('Por favor ingrese un correo válido');
            return;
        }
        if (!activeQr || !qrImage || !person) return;

        isSending = true;
        try {
            const subject = `Acceso temporal QR - ${person.name} - ${activeQr.reason}`;
            const body = `Estimado/a ${person.name},

Se adjunta tu Credencial de Acceso Temporal en formato QR, que sustituye temporalmente tu tarjeta de acceso (${activeQr.mediaTypeName || 'medio de acceso'}).

Detalles:
• Motivo: ${activeQr.reason}
• No. Empleado: ${person.employee_no || '-'}
• Dependencia: ${person.dependency || '-'}
• Fecha de emisión: ${new Date(activeQr.created_at).toLocaleDateString('es-MX')}

Presenta el código QR como imagen o en el archivo PDF al personal de Seguridad en el módulo "Sin Tarjeta". El código es personal y puede ser revocado en cualquier momento.

Atentamente,
Control de Accesos - Nexa`;

            const pngBlob = dataUrlToBlob(qrImage);
            const pngFile = new File([pngBlob], `${personFileBase()}.png`, { type: 'image/png' });

            let pdfFile: File | null = null;
            try {
                const { generateTemporaryAccessQrPdf } = await import('../../utils/pdfGenerator');
                const doc = await generateTemporaryAccessQrPdf(
                    {
                        personName: person.name,
                        employeeNo: person.employee_no,
                        reason: activeQr.reason,
                        mediaName: activeQr.mediaTypeName,
                        qrDataUrl: qrImage,
                        token: activeQr.token,
                    },
                    `${personFileBase()}.pdf`,
                    false,
                );
                pdfFile = new File([doc.output('blob')], `${personFileBase()}.pdf`, {
                    type: 'application/pdf',
                });
            } catch (error) {
                handleError(error, 'Preparar archivos para envío');
            }

            const files = pdfFile ? [pngFile, pdfFile] : [pngFile];

            if (
                typeof navigator !== 'undefined' &&
                navigator.share &&
                navigator.canShare &&
                navigator.canShare({ files })
            ) {
                try {
                    await navigator.share({ title: subject, text: body, files });
                    showEmailPrompt = false;
                    return;
                } catch (error) {
                    console.warn('Share failed, falling back:', error);
                }
            }

            if (showEmailPrompt && tempEmail && saveEmailPermanently && person.id) {
                isSavingEmail = true;
                try {
                    const { error } = await supabase
                        .from('personnel')
                        .update({ email: tempEmail })
                        .eq('id', person.id);
                    if (error) throw error;
                } catch (error) {
                    handleError(error, 'Guardar Correo');
                } finally {
                    isSavingEmail = false;
                }
            }

            saveAs(pngBlob, `${personFileBase()}.png`);
            if (pdfFile) saveAs(pdfFile, `${personFileBase()}.pdf`);
            toast.success('Descargando QR para adjuntar...');

            const mailtoUrl = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
            window.location.href = mailtoUrl;
            showEmailPrompt = false;
        } finally {
            isSending = false;
        }
    }
</script>

<Modal bind:isOpen title="QR de acceso temporal" size="xl" onclose={() => (activeQr = null)}>
    {#if person}
        <div class="space-y-5">
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <p class="text-sm font-bold text-slate-900">{person.name}</p>
                        <p class="text-xs text-slate-500">
                            # {person.employee_no || '—'} · {person.dependency || '—'}
                        </p>
                    </div>
                    <Badge
                        variant={cardStatusInfo.tone === 'rose'
                            ? 'rose'
                            : cardStatusInfo.tone === 'emerald'
                              ? 'emerald'
                              : cardStatusInfo.tone === 'sky'
                                ? 'blue'
                                : 'slate'}
                    >
                        Estatus tarjeta: {cardStatusInfo.label}
                    </Badge>
                </div>
            </div>

            {#if showEmailPrompt && activeQr}
                <div class="rounded-xl border border-blue-100 bg-blue-50/50 p-4 space-y-3">
                    <div class="flex items-center gap-2 text-blue-600">
                        <Mail size={18} />
                        <h3 class="text-sm font-bold">Enviar por correo</h3>
                    </div>
                    <p class="text-xs text-slate-500">Ingresa el correo al que se enviará el QR.</p>
                    <input
                        type="email"
                        class="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm font-medium focus-visible:ring-4 focus-visible:ring-blue-500/10 focus-visible:border-blue-500"
                        placeholder="ejemplo@correo.com"
                        bind:value={tempEmail}
                    />
                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <label
                            class="flex items-center gap-2 cursor-pointer text-xs text-slate-600 font-medium"
                        >
                            <input
                                type="checkbox"
                                class="w-4 h-4 rounded border-slate-300 text-blue-600"
                                bind:checked={saveEmailPermanently}
                            />
                            Guardar en la ficha del empleado
                        </label>
                        <div class="flex gap-2">
                            <Button variant="ghost" size="sm" onclick={() => (showEmailPrompt = false)}>
                                Cancelar
                            </Button>
                            <Button
                                variant="primary"
                                size="sm"
                                onclick={handleSendEmail}
                                loading={isSavingEmail || isSending}
                            >
                                Confirmar y enviar
                            </Button>
                        </div>
                    </div>
                </div>
            {/if}

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div class="space-y-3">
                    {#if isLoadingQr}
                        <div class="py-8 text-center text-slate-400">
                            <RefreshCw class="animate-spin inline" size={20} />
                        </div>
                    {:else if activeQr}
                        <h3 class="text-xs font-bold text-slate-400 uppercase tracking-widest">QR vigente</h3>
                        <div
                            class="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm text-emerald-800 space-y-1"
                        >
                            <p class="font-bold">Esta persona ya tiene un QR vigente.</p>
                            <p class="text-xs">
                                Solo puede existir un QR a la vez. Revócalo si necesitas generar uno nuevo con
                                otro motivo o medio.
                            </p>
                        </div>
                    {:else}
                        <h3 class="text-xs font-bold text-slate-400 uppercase tracking-widest">Generar QR</h3>
                        <div>
                            <label class="block text-xs font-semibold text-slate-600 mb-1" for="qr-media">
                                Medio de acceso a sustituir
                            </label>
                            <Select
                                id="qr-media"
                                bind:value={selectedMediaId}
                                options={mediaOptions.map((m: any) => ({
                                    value: String(m.id),
                                    label: m.name,
                                }))}
                                placeholder="Seleccionar medio..."
                                disabled={isCreating || mediaOptions.length === 0}
                            />
                            {#if mediaOptions.length === 0}
                                <p class="text-[11px] text-rose-600 mt-1">
                                    No hay medios activos que coincidan con la configuración del módulo Sin
                                    tarjeta.
                                </p>
                            {/if}
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-600 mb-1" for="qr-reason">
                                Motivo que se guardará al escanear
                            </label>
                            <Select
                                id="qr-reason"
                                bind:value={selectedReason}
                                options={reasons}
                                placeholder="Seleccionar motivo..."
                                disabled={isCreating}
                            />
                        </div>
                        <Button
                            variant="primary"
                            class="w-full"
                            onclick={handleGenerate}
                            loading={isCreating}
                            disabled={!networkStore.isOnline || mediaOptions.length === 0}
                        >
                            <QrIcon size={18} class="mr-2" />
                            Generar QR temporal
                        </Button>
                        <p class="text-[11px] text-slate-500 leading-relaxed">
                            El QR no caduca; se elimina al revocarlo manualmente o automáticamente cuando se
                            asigna/reemplaza una tarjeta del mismo medio o la persona causa baja.
                        </p>
                    {/if}
                </div>

                <div class="space-y-3">
                    <h3 class="text-xs font-bold text-slate-400 uppercase tracking-widest">Vista previa</h3>
                    {#if activeQr}
                        <div class="rounded-xl border border-slate-200 p-4 text-center space-y-3">
                            <div class="flex flex-wrap items-center justify-center gap-2">
                                <Badge variant="emerald">Vigente</Badge>
                                <span class="text-xs text-slate-500">
                                    {activeQr.mediaTypeName || 'Medio'} · {activeQr.reason}
                                </span>
                            </div>
                            {#if isGeneratingImage}
                                <div class="h-48 flex items-center justify-center text-slate-400">
                                    <RefreshCw class="animate-spin" size={22} />
                                </div>
                            {:else if qrImage}
                                <img
                                    src={qrImage}
                                    alt="Código QR de acceso temporal"
                                    class="mx-auto w-48 h-48 rounded-lg border border-slate-100 bg-white p-1"
                                />
                            {/if}
                            <div class="flex flex-wrap justify-center gap-2">
                                <Button
                                    variant="soft-blue"
                                    size="sm"
                                    onclick={handleDownloadPng}
                                    disabled={!qrImage}
                                >
                                    <Download size={15} class="mr-1.5" /> PNG
                                </Button>
                                <Button
                                    variant="soft-slate"
                                    size="sm"
                                    onclick={handleDownloadPdf}
                                    disabled={!qrImage}
                                >
                                    <FileText size={15} class="mr-1.5" /> PDF
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onclick={handleSendEmail}
                                    disabled={!qrImage || isSending}
                                    loading={isSending}
                                >
                                    <Mail size={15} class="mr-1.5" /> Enviar
                                </Button>
                                <Button variant="soft-rose" size="sm" onclick={handleRevoke}>
                                    <Ban size={15} class="mr-1.5" /> Revocar
                                </Button>
                            </div>
                            <p class="text-[11px] text-slate-400">
                                Generado {new Date(activeQr.created_at).toLocaleString('es-MX')}
                                {#if activeQr.createdByName}
                                    · {activeQr.createdByName}{/if}
                            </p>
                        </div>
                    {:else}
                        <div
                            class="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center text-xs text-slate-400"
                        >
                            No hay un QR vigente para esta persona.
                        </div>
                    {/if}
                </div>
            </div>
        </div>
    {:else}
        <div class="p-6 text-center text-sm text-slate-500">No hay persona seleccionada.</div>
    {/if}

    {#snippet footer()}
        <Button variant="ghost" onclick={() => (isOpen = false)}>
            <X size={18} class="mr-2" /> Cerrar
        </Button>
    {/snippet}
</Modal>
