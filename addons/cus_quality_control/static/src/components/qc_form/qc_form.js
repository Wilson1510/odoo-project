/** @odoo-module **/

import { Component, useState, onWillStart, onMounted } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { PickingSelector } from "../picking_selector/picking_selector";
import { SampleCard } from "../sample_card/sample_card";
import { RejectionModal } from "../rejection_modal/rejection_modal";
import { ChangeReasonModal } from "../change_reason_modal/change_reason_modal";
import { ProductCard } from "../product_card/product_card";
import { ProductSelection } from "./product_selection";
import { QcFormHeader } from "./qc_form_header";
import { QcFormFooter } from "./qc_form_footer";
import { QcFormFlashMessages } from "./qc_form_flash_messages";
import { QcModeSelector } from "./qc_mode_selector";
import { loadFontAwesome, loadTailwindCDN, scrollToAcceptanceSection } from "./qc_form_dom_utils";
import { mapExistingMeasurements } from "./qc_measurement_map";
import {
    persistQcEditSessionToStorage,
    readInitialLayoutMode,
    restoreQcEditSessionFromRefreshIfNeeded,
} from "./qc_form_session_layout";
import {
    buildQcSubmitPayload,
    buildSamplesPayloadForSubmit,
    getSubmitPrerequisiteErrors,
    uploadNewPhotosPerSample,
} from "./qc_form_submit";
import {
    appendMeasurementReading,
    appendSample,
    createInitialProductData,
    mergeFilesIntoSample,
    removeExistingPhotoById,
    removeMeasurementReading,
    removeSampleByUid,
    removeSampleFileByIndex,
    setMeasurementCell,
    setSampleNote,
} from "./qc_form_samples";

export class QCFormComponent extends Component {
    static template = "cus_quality_control.QCFormComponent";
    static components = {
        PickingSelector,
        SampleCard,
        RejectionModal,
        ChangeReasonModal,
        ProductCard,
        ProductSelection,
        QcFormHeader,
        QcFormFooter,
        QcFormFlashMessages,
        QcModeSelector,
    };
    static props = {
        action: { type: Object, optional: true },
    };

    setup() {
        // Services
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.qcService = useService("qc");
        
        // Reactive State
        this.state = useState({
            // ============================================================
            // MODE & LOADING
            // ============================================================
            mode: 'create',              // 'create' | 'edit'
            isLoading: false,
            isSubmitting: false,
            
            // ============================================================
            // PICKING SELECTION
            // ============================================================
            pickings: [],                // Array of picking objects
            selectedPickingId: null,     // Currently selected picking
            
            // ============================================================
            // PRODUCTS
            // ============================================================
            products: [],                // Products in selected picking
            currentProductId: null,      // Currently active product (move_id)
            
            // ============================================================
            // SAMPLES PER PRODUCT
            // Structure: {
            //   [moveId]: {
            //     samples: [
            //       {
            //         sampleNumber: 1,
            //         measurements: { [paramId]: { values: [...] } },
            //         note: '',
            //         files: [],           // New files to upload
            //         existingPhotos: [],  // Existing attachment data (kept ones will be copied in edit mode)
            //       }
            //     ],
            //     acceptance: 'pending', // 'pending' | 'accepted' | 'rejected'
            //     rejection: null,       // Rejection data if rejected
            //   }
            // }
            // ============================================================
            productData: {},
            
            // ============================================================
            // REFERENCE DATA
            // ============================================================
            rejectReasons: [],           // Loaded once on init
            
            // ============================================================
            // EDIT MODE
            // ============================================================
            existingQCData: null,        // Pre-loaded QC data for edit
            existingSampleIds: {},       // { [moveId]: { [sampleIdx]: sampleId } }
            existingRejectionIds: {},    // { [moveId]: rejectionSampleId }
            deletedSampleIds: [],        // Sample IDs to delete on submit
            
            // ============================================================
            // MODALS
            // ============================================================
            showRejectionModal: false,
            rejectionModalProductId: null,
            showChangeReasonModal: false,
            changeReason: '',
            
            // ============================================================
            // UI STATE
            // ============================================================
            successMessage: '',
            errorMessage: '',
            
            // ============================================================
            // LAYOUT MODE
            // ============================================================
            layoutMode: 'mobile',        // 'mobile' | 'desktop' (default: mobile)
        });
        
        // Lifecycle
        onWillStart(async () => {
            // Load external dependencies
            loadTailwindCDN();
            loadFontAwesome();
            
            await restoreQcEditSessionFromRefreshIfNeeded(this.props, (id) =>
                this.qcService.getExistingQCData(id)
            );
            this.state.layoutMode = readInitialLayoutMode(this.props.action);
            
            // Load initial data
            await this.loadInitialData();
        });
        
        onMounted(() => {
            this.checkEditMode();
        });
    }
    
    // ============================================================
    // LIFECYCLE METHODS
    // ============================================================
    
    async loadInitialData() {
        this.state.isLoading = true;
        try {
            // Load reject reasons (needed for rejection modal)
            const rejectReasons = await this.qcService.getRejectReasons();
            this.state.rejectReasons = rejectReasons;
            
            // Load pickings for current mode
            await this.loadPickings();
        } catch (error) {
            console.error('Failed to load initial data:', error);
        } finally {
            this.state.isLoading = false;
        }
    }

    checkEditMode() {
        // Priority 1: Check for QC data from action context (from button in form view)
        if (this.props.action?.context?.edit_mode && this.props.action?.context?.qc_data) {
            const data = this.props.action.context.qc_data;
            this.state.existingQCData = data;
            this.state.mode = 'edit';
            
            persistQcEditSessionToStorage(data.picking_id, this.state.layoutMode);
            
            this.initEditMode(data);
            return;
        }
        
        // Priority 2: Check for existing QC data passed from template/DOM
        const dataElement = document.getElementById('existing-qc-data-owl');
        if (dataElement && dataElement.dataset.json) {
            try {
                const data = JSON.parse(dataElement.dataset.json);
                if (data) {
                    this.state.existingQCData = data;
                    this.state.mode = 'edit';
                    this.initEditMode(data);
                    return;
                }
            } catch (e) {
                console.error('Error parsing existing QC data:', e);
            }
        }
        
        console.log('No edit mode data found, starting in create mode');
    }
    
    async initEditMode(data) {
        this.state.selectedPickingId = data.picking_id;
        
        try {
            // Load products first
            await this.loadProducts(data.picking_id);
            
            // Prefill all products (URL-based edit has all data)
            await this.prefillExistingData(data);
            
            // IMPORTANT: Don't auto-select product - let user choose
        } catch (error) {
            console.error('Failed to load products:', error);
        }
    }
    
    async prefillExistingData(data) {
        if (!data.products) return;
        
        for (const productQC of data.products) {
            const product = this.state.products.find(p => p.product_id === productQC.product_id);
            if (!product) {
                console.warn('Product not found for prefill:', productQC.product_id);
                continue;
            }
            
            // Map existing samples to state
            const samples = [];
            for (const [idx, sample] of productQC.samples.entries()) {
                // Load existing photos if attachment_ids is array of IDs
                let existingPhotos = [];
                if (sample.attachment_ids && Array.isArray(sample.attachment_ids) && sample.attachment_ids.length > 0) {
                    // Check if it's array of IDs (numbers) or already full objects
                    if (typeof sample.attachment_ids[0] === 'number') {
                        // Need to load attachment data from API
                        try {
                            existingPhotos = await this.qcService.getAttachments(sample.attachment_ids);
                        } catch (error) {
                            console.error('Failed to load attachments:', error);
                        }
                    } else {
                        // Already full objects
                        existingPhotos = sample.attachment_ids;
                    }
                }
                
                samples.push({
                    _uid: `sample_${sample.sample_id || Date.now()}_${idx}`,  // Unique ID for OWL tracking
                    sampleNumber: sample.sample_number || (idx + 1),
                    measurements: mapExistingMeasurements(sample.measurements, product.parameters),
                    note: sample.note || '',
                    files: [],
                    existingPhotos: existingPhotos,
                    _existingId: sample.sample_id,
                });
            }
            
            // Track sample IDs for edit
            this.state.existingSampleIds[product.id] = {};
            samples.forEach((s, idx) => {
                if (s._existingId) {
                    this.state.existingSampleIds[product.id][idx + 1] = s._existingId;
                }
            });
            
            // Handle rejection data - map reason name
            let rejectionData = null;
            if (productQC.rejection) {
                const reason = this.state.rejectReasons.find(
                    r => r.id === productQC.rejection.qc_reject_reason_id
                );
                rejectionData = {
                    ...productQC.rejection,
                    reason_name: reason ? reason.name : (productQC.rejection.reason_name || 'Unknown'),
                };
            }
            
            this.state.productData[product.id] = {
                samples,
                acceptance: productQC.rejection ? 'rejected' : 'accepted',
                rejection: rejectionData,
            };
            
            // Track rejection ID
            if (productQC.rejection_sample_id) {
                this.state.existingRejectionIds[product.id] = productQC.rejection_sample_id;
            }
        }
    }
    
    // ============================================================
    // PICKING ACTIONS
    // ============================================================
    
    async loadPickings() {
        this.state.isLoading = true;
        try {
            const pickings = await this.qcService.getPickings(this.state.mode);
            this.state.pickings = pickings;
        } catch (error) {
            // Error already handled by service (notification shown)
            // Suppress error and leave pickings empty
            console.error('Failed to load pickings:', error);
            this.state.pickings = [];
        } finally {
            this.state.isLoading = false;
        }
    }
    
    async selectPicking(pickingId) {
        this.state.selectedPickingId = pickingId;
        this.state.products = [];
        this.state.currentProductId = null;
        this.state.productData = {};
        
        try {
            await this.loadProducts(pickingId);
        } catch (error) {
            // Error already handled by service (notification shown)
            console.error('Failed to load products after picking selection:', error);
            this.state.selectedPickingId = null;
        }
    }
    
    clearPicking() {
        this.state.selectedPickingId = null;
        this.state.products = [];
        this.state.currentProductId = null;
        this.state.productData = {};
    }
    
    // ============================================================
    // PRODUCT ACTIONS
    // ============================================================
    
    async loadProducts(pickingId) {
        this.state.isLoading = true;
        try {
            const products = await this.qcService.getProducts(pickingId, this.state.mode);
            const productsWithQP = products.filter(p => p.parameters && p.parameters.length > 0);
            if (productsWithQP.length === 0) {
                this.qcService.showWarning('Tidak ada barang yang perlu diperiksa');
                this.clearPicking();
                return;
            }
            
            this.state.products = productsWithQP;

            productsWithQP.forEach(product => {
                if (!this.state.productData[product.id]) {
                    this.initializeProductData(product);
                }
            });
        } catch (error) {
            // Error already handled by service (notification shown)
            // Suppress error and leave products empty
            console.error('Failed to load products:', error);
            this.state.products = [];
        } finally {
            this.state.isLoading = false;
        }
    }
    
    selectProduct(productId) {
        this.state.currentProductId = productId;
    }
    
    // ============================================================
    // EVENT HANDLERS
    // ============================================================
    
    async onModeChange(mode) {
        if (mode === this.state.mode) return;
        
        this.state.mode = mode;
        this.state.selectedPickingId = null;
        this.state.products = [];
        this.state.currentProductId = null;
        this.state.productData = {};
        
        try {
            await this.loadPickings();
        } catch (error) {
            console.error('Failed to load pickings:', error);
            this.state.pickings = [];
        }
    }
    
    async onPickingSelect(pickingId) {
        this.state.selectedPickingId = pickingId;
        this.state.products = [];
        this.state.currentProductId = null;
        this.state.productData = {};
        
        if (pickingId) {
            try {
                await this.loadProducts(pickingId);
            } catch (error) {
                console.error('Failed to load products:', error);
                this.state.products = [];
            }
        }
    }
    
    async onProductSelect(productId) {
        this.state.currentProductId = productId;
        this.state.successMessage = '';
        this.state.errorMessage = '';

        
        // If edit mode, check if we need to load existing data
        if (this.state.mode === 'edit') {
            const hasExistingData = this.hasExistingQCData(productId);
            
            if (!hasExistingData) {
                await this.loadProductQCData(productId);
            } else {
                console.log('Product data already loaded (URL-based edit)');
            }
        }
    }

    _samplesHasExistingId(productId) {
        const productData = this.state.productData[productId];
        if (productData.samples && productData.samples.length > 0) {
            const hasExistingId = productData.samples.some(s => s._existingId);
            if (hasExistingId) return true;
        }
        return false;
    }

    _hasExistingQCData(productId) {
        if (!this.state.existingQCData || !this.state.existingQCData.products) return false;

        const product = this.state.products.find(p => p.id === productId);
        if (!product) return false;

        const hasInExistingData = this.state.existingQCData.products.some(
            p => p.product_id === product.product_id
        );
        if (hasInExistingData) return true;
        return false;
    }
    
    hasExistingQCData(productId) {
        if (!this.state.productData[productId]) return false;
        if (this._samplesHasExistingId(productId)) return true;
        if (this._hasExistingQCData(productId)) return true;
        
        return false;
    }
    
    async loadProductQCData(productId) {
        try {
            const product = this.state.products.find(p => p.id === productId);
            if (!product) return;
            
            const response = await this.qcService.getProductQCData(
                this.state.selectedPickingId,
                product.product_id
            );
            
            if (response && response.product_id) {
                // Create a minimal structure like initEditMode expects
                const qcData = {
                    picking_id: this.state.selectedPickingId,
                    products: [response]  // Single product
                };
                this.prefillExistingData(qcData);

            } else {
                console.log('No existing QC data for this product');
                // Initialize empty form (productData will be created on first interaction)
            }
        } catch (error) {
            console.error('Failed to load product QC data:', error);
            this.qcService.showError('Gagal memuat data QC: ' + error.message);
        }
    }
    
    // Wrapper methods for event handlers (avoiding inline arrow functions in template)
    onMeasurementValueChange(ev) {
        const el = ev.target;
        const productId = parseInt(el.dataset.productId);
        const sampleIdx = parseInt(el.dataset.sampleIdx);
        const paramId = parseInt(el.dataset.paramId);
        const valIdx = parseInt(el.dataset.valIdx);
        const uomId = parseInt(el.dataset.uomId);
        const value = el.value;
        
        this.onMeasurementChange(productId, sampleIdx, paramId, valIdx, value, uomId);
    }
    
    onMeasurementUomChange(ev) {
        const el = ev.target;
        const productId = parseInt(el.dataset.productId);
        const sampleIdx = parseInt(el.dataset.sampleIdx);
        const paramId = parseInt(el.dataset.paramId);
        const valIdx = parseInt(el.dataset.valIdx);
        const value = el.dataset.value;
        const uomId = parseInt(el.value);
        
        this.onMeasurementChange(productId, sampleIdx, paramId, valIdx, value, uomId);
    }
    
    onNoteChangeHandler(ev) {
        const el = ev.target;
        const productId = parseInt(el.dataset.productId);
        const sampleIdx = parseInt(el.dataset.sampleIdx);
        const note = el.value;
        
        this.onNoteChange(productId, sampleIdx, note);
    }
    
    onBackClick() {
        const confirmLeave = confirm('Ada data yang belum disimpan. Yakin ingin keluar?');
        if (!confirmLeave) {
            return;
        }

        if (this.state.currentProductId) {
            this.state.currentProductId = null;
        } 
        if (this.state.selectedPickingId) {
            this.state.selectedPickingId = null;
            this.state.products = [];
        }
        this.qcService.goBack();
    }
    
    initializeProductData(product) {
        this.state.productData[product.id] = createInitialProductData(product);
    }

    onAddSample(productId) {
        const productData = this.state.productData[productId];
        const product = this.state.products.find((p) => p.id === productId);
        if (!productData || !product) {
            return;
        }
        appendSample(productData, product.parameters);
    }

    onRemoveSample(productId, sampleUid) {
        const productData = this.state.productData[productId];
        if (!productData) {
            return;
        }
        const minSamples = 1;
        if (productData.samples.length <= minSamples) {
            this.qcService.showWarning(`Minimal ${minSamples} sampel diperlukan`);
            return;
        }
        removeSampleByUid(productData, sampleUid, this.state.deletedSampleIds);
    }

    onMeasurementChange(productId, sampleIndex, paramId, valueIndex, value, uomId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        setMeasurementCell(sample, paramId, valueIndex, value, uomId);
    }

    onAddMeasurementValue(productId, sampleIndex, paramId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        appendMeasurementReading(sample, paramId);
    }

    onRemoveMeasurementValue(productId, sampleIndex, paramId, valueIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        removeMeasurementReading(sample, paramId, valueIndex);
    }

    onNoteChange(productId, sampleIndex, note) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        setSampleNote(sample, note);
    }

    onFilesAdd(productId, sampleIndex, files) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        mergeFilesIntoSample(sample, files);
    }

    onFileRemove(productId, sampleIndex, fileIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        removeSampleFileByIndex(sample, fileIndex);
    }

    onExistingPhotoRemove(productId, sampleIndex, photoId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        removeExistingPhotoById(sample, photoId);
    }

    // ============================================================
    // ACCEPTANCE ACTIONS
    // ============================================================

    setAcceptance(productId, status) {
        const productData = this.state.productData[productId];
        if (!productData) return;
        
        productData.acceptance = status;
        
        if (status !== 'rejected') {
            productData.rejection = null;
        }
    }
    
    openRejectionModal(productId) {
        this.state.rejectionModalProductId = productId;
        this.state.showRejectionModal = true;
    }
    
    closeRejectionModal() {
        this.state.showRejectionModal = false;
        this.state.rejectionModalProductId = null;
    }
    
    setRejection(productId, rejectionData) {
        const productData = this.state.productData[productId];
        if (!productData) return;
        
        productData.acceptance = 'rejected';
        productData.rejection = rejectionData;
        this.closeRejectionModal();
    }
    
    onAcceptAll(productId) {
        const productData = this.state.productData[productId];
        if (productData) {
            productData.acceptance = 'accepted';
            productData.rejection = null;
        }
    }
    
    onRejectClick(productId) {
        this.state.rejectionModalProductId = productId;
        this.state.showRejectionModal = true;
    }
    
    onRejectionConfirm(rejectionData) {
        const productId = this.state.rejectionModalProductId;
        const productData = this.state.productData[productId];
        
        if (productData) {
            const reason = this.state.rejectReasons.find(r => r.id === rejectionData.qc_reject_reason_id);
            
            productData.acceptance = 'rejected';
            productData.rejection = {
                ...rejectionData,
                reason_name: reason ? reason.name : 'Unknown',
            };
        }
        
        this.state.showRejectionModal = false;
        this.state.rejectionModalProductId = null;

        scrollToAcceptanceSection(productId);
    }

    onRejectionCancel() {
        this.state.showRejectionModal = false;
        this.state.rejectionModalProductId = null;
    }
    
    onCancelAcceptance(productId) {
        const productData = this.state.productData[productId];
        if (productData) {
            productData.acceptance = 'pending';
            productData.rejection = null;
        }
    }
    
    // ============================================================
    // MODE ACTIONS
    // ============================================================
    
    async setMode(mode) {
        if (mode === this.state.mode) return;
        
        this.state.mode = mode;
        this.clearPicking();
        
        try {
            await this.loadPickings();
        } catch (error) {
            // Error already handled by service (notification shown)
            console.error('Failed to load pickings after mode change:', error);
        }
    }
    
    // ============================================================
    // SUBMISSION
    // ============================================================
    
    async onSubmit() {
        const productId = this.state.currentProductId;
        const productData = this.state.productData[productId];
        const product = this.state.products.find(p => p.id === productId);
        
        if (!productData || !product) return;
        
        // Check if edit mode needs change reason
        const isEditMode = this.state.mode === 'edit' || this.state.existingQCData !== null;
        
        if (isEditMode && !this.state.changeReason) {

            this.state.showChangeReasonModal = true;
            return;
        }
        
        await this.submitProduct();
    }
    
    onChangeReasonConfirm(reason) {
        this.state.changeReason = reason;
        this.state.showChangeReasonModal = false;
        this.submitProduct();
    }
    
    onChangeReasonCancel() {
        this.state.showChangeReasonModal = false;
    }

    _passPrerequisiteValidation(productData, product) {
        if (!productData || !product) return false;

        const prereqErrors = getSubmitPrerequisiteErrors(productData);
        if (prereqErrors.length > 0) {
            prereqErrors.forEach((msg) => this.qcService.showError(msg));
            return false;
        }
        
        const validation = this.qcService.validateMeasurements(productData);
        if (!validation.valid) {
            validation.errors.forEach(e => this.qcService.showError(e));
            return false;
        }
        
        if (productData.acceptance === "rejected") {
            const rejValidation = this.qcService.validateRejection(
                productData.rejection, product.qty
            );
            if (!rejValidation.valid) {
                rejValidation.errors.forEach(e => this.qcService.showError(e));
                return false;
            }
        }

        return true;
    }

    async _buildSubmitPayload(productData, product, productId) {
        const attachmentIdsPerSample = await uploadNewPhotosPerSample(
            this.qcService,
            this.state.selectedPickingId,
            product.product_name,
            productData.samples
        );

        const samplesPayload = buildSamplesPayloadForSubmit(
            productData.samples,
            attachmentIdsPerSample
        );

        const payload = buildQcSubmitPayload({
            pickingId: this.state.selectedPickingId,
            moveId: productId,
            productId: product.product_id,
            samples: samplesPayload,
            rejection: productData.rejection,
            editMode: this.state.mode === "edit" || this.state.existingQCData !== null,
            deletedSampleIds: this.state.deletedSampleIds,
            changeReason: this.state.changeReason,
        });

        return payload;
    }
    
    async submitProduct() {
        const productId = this.state.currentProductId;
        const productData = this.state.productData[productId];
        const product = this.state.products.find(p => p.id === productId);

        if (!this._passPrerequisiteValidation(productData, product)) {
            return;
        }

        this.state.isSubmitting = true;
        this.state.errorMessage = "";

        try {
            const payload = await this._buildSubmitPayload(productData, product, productId);
            await this.qcService.submitQC(payload);

            this.handleSubmitSuccess(productId);
        } catch (error) {
            this.state.errorMessage = error.message;
            setTimeout(() => this.state.errorMessage = "", 2000);
        } finally {
            this.state.isSubmitting = false;
        }
    }

    handleSubmitSuccess(productId) {
        this.state.successMessage = 'Data QC berhasil disimpan!';

        if (this.state.layoutMode === 'desktop' && this.state.selectedPickingId) {
            window.location.href = `/web#id=${this.state.selectedPickingId}&model=stock.picking&view_type=form`;
            return;
        }
        
        // Mobile mode logic:
        // Remove product from list
        this.state.products = this.state.products.filter(p => p.id !== productId);
        delete this.state.productData[productId];

        this.state.currentProductId = null;
        this.state.changeReason = '';
        this.state.deletedSampleIds = [];

        if (this.state.products.length === 0) {
            setTimeout(() => {
                this.state.selectedPickingId = null;
                this.loadPickings();
            }, 2000);
        }
        
        setTimeout(() => {
            this.state.successMessage = '';
            this.state.errorMessage = '';
        }, 2000);
    }
    
    // ============================================================
    // COMPUTED GETTERS
    // ============================================================
    
    get currentProduct() {
        return this.state.products.find(p => p.id === this.state.currentProductId);
    }
    
    get currentProductData() {
        return this.state.productData[this.state.currentProductId];
    }
    
    get selectedPicking() {
        return this.state.pickings.find(p => p.id === this.state.selectedPickingId);
    }

    get isProductSelected() {
        return this.state.currentProductId !== null;
    }
    
    get canSubmit() {
        if (!this.state.currentProductId) return false;
        
        const productData = this.currentProductData;
        if (!productData) return false;
        
        return productData.acceptance !== 'pending';
    }

    get submitButtonText() {
        if (this.state.isSubmitting) {
            return 'Menyimpan...';
        }
        if (this.state.mode === 'edit') {
            return 'Update Hasil QC';
        }
        return 'Simpan & Lanjutkan';
    }
}

registry.category("actions").add("qc_form_owl", QCFormComponent);
