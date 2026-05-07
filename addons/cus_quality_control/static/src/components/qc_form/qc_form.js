/** @odoo-module **/

import { Component, useState, onWillStart, onMounted } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { PickingSelector } from "../picking_selector/picking_selector";
import { SampleCard } from "../sample_card/sample_card";
import { RejectionModal } from "../rejection_modal/rejection_modal";
import { ChangeReasonModal } from "../change_reason_modal/change_reason_modal";
import { ProductCard } from "../product_card/product_card";

export class QCFormComponent extends Component {
    static template = "cus_quality_control.QCFormComponent";
    static components = { PickingSelector, SampleCard, RejectionModal, ChangeReasonModal, ProductCard };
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
            pickingSearchTerm: '',       // Search input value
            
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
            this.loadTailwindCDN();
            this.loadFontAwesome();
            
            // Check for refresh with edit session
            await this.checkRefreshWithEditSession();
            
            // Read layout mode from action context or sessionStorage
            this.initLayoutMode();
            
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
    
    async checkRefreshWithEditSession() {
        // Check if this is a refresh from edit mode (sessionStorage has picking_id)
        const savedPickingId = sessionStorage.getItem('qc_edit_picking_id');
        const savedLayoutMode = sessionStorage.getItem('qc_edit_layout_mode');
        
        // IMPORTANT: If this is a fresh mobile action from menu, clear session and skip restore
        const isFreshMobileAction = this.props.action?.context?.layout_mode === 'mobile' && 
                                   !this.props.action?.context?.edit_mode;
        
        if (isFreshMobileAction) {
            console.log('🆕 Fresh mobile action detected - clearing edit session');
            sessionStorage.removeItem('qc_edit_picking_id');
            sessionStorage.removeItem('qc_edit_layout_mode');
            return; // Skip restore
        }
        
        console.log('🔍 Checking edit session:', { savedPickingId, savedLayoutMode, action: this.props.action });
        
        // If no action context but sessionStorage has edit session, restore it
        if (savedPickingId && !this.props.action?.context?.qc_data) {
            try {
                console.log('🔄 Restoring edit session from refresh...', { savedPickingId, savedLayoutMode });
                
                // Fetch QC data using RPC (same as action_open_qc_edit_form_owl)
                const pickingId = parseInt(savedPickingId);
                const qcData = await this.qcService.getExistingQCData(pickingId);
                
                if (qcData) {
                    // Simulate action context for edit mode
                    if (!this.props.action) {
                        this.props.action = {};
                    }
                    if (!this.props.action.context) {
                        this.props.action.context = {};
                    }
                    
                    this.props.action.context.edit_mode = true;
                    this.props.action.context.picking_id = pickingId;
                    this.props.action.context.qc_data = qcData;
                    this.props.action.context.layout_mode = savedLayoutMode || 'desktop';
                    
                    console.log('✅ Edit session restored successfully');
                } else {
                    // No data found, clear session
                    sessionStorage.removeItem('qc_edit_picking_id');
                    sessionStorage.removeItem('qc_edit_layout_mode');
                }
            } catch (error) {
                console.error('❌ Failed to restore edit session:', error);
                // Clear invalid session
                sessionStorage.removeItem('qc_edit_picking_id');
                sessionStorage.removeItem('qc_edit_layout_mode');
            }
        }
    }
    
    initLayoutMode() {
        // Read layout mode from action context or sessionStorage
        if (this.props.action?.context?.layout_mode) {
            this.state.layoutMode = this.props.action.context.layout_mode;

        } else {
            // Fallback to sessionStorage or default
            const savedMode = sessionStorage.getItem('qc_edit_layout_mode');
            this.state.layoutMode = savedMode || 'mobile';
        }
    }
    
    loadTailwindCDN() {
        if (document.querySelector('script[src*="tailwindcss"]')) {
            return;
        }
        const tailwindScript = document.createElement('script');
        tailwindScript.src = 'https://cdn.tailwindcss.com';
        document.head.appendChild(tailwindScript);
    }
    
    loadFontAwesome() {
        if (document.querySelector('link[href*="font-awesome"]')) {
            return;
        }
        const fontAwesomeLink = document.createElement('link');
        fontAwesomeLink.rel = 'stylesheet';
        fontAwesomeLink.href = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css';
        document.head.appendChild(fontAwesomeLink);
    }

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
            
            // Save to sessionStorage for refresh persistence
            sessionStorage.setItem('qc_edit_picking_id', data.picking_id);
            sessionStorage.setItem('qc_edit_layout_mode', this.state.layoutMode);
            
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
                    measurements: this.mapExistingMeasurements(sample.measurements, product.parameters),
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
    
    /**
     * Map measurements from API response (measurements object keyed by param ID)
     * API Structure: { 1882: [{value, uom_id, sequence}], 1883: [...] }
     */
    mapExistingMeasurements(measurementsObj, parameters) {
        const measurements = {};
        
        parameters.forEach(param => {
            const paramMeasurements = measurementsObj?.[param.id] || [];
            
            // Ensure it's an array
            const valuesArray = Array.isArray(paramMeasurements) ? paramMeasurements : [];
            
            measurements[param.id] = {
                values: valuesArray.length > 0 
                    ? valuesArray.map((v, idx) => ({
                        // Convert value to string for input compatibility
                        value: v.value !== null && v.value !== undefined ? String(v.value) : '',
                        uom_id: v.uom_id,
                        sequence: v.sequence || (idx + 1),
                    }))
                    : [{ value: '', uom_id: param.allowed_uoms?.[0]?.id, sequence: 1 }]
            };
        });
        
        return measurements;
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
            
            // Filter products that have quality points
            const productsWithQP = products.filter(p => p.parameters && p.parameters.length > 0);
            
            // If no products with quality points, reject this picking
            if (productsWithQP.length === 0) {
                this.qcService.showWarning(
                    'Tidak ada barang yang perlu diperiksa'
                );
                // Clear picking selection
                this.clearPicking();
                return;
            }
            
            this.state.products = productsWithQP;
            
            // Initialize productData for each product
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
    
    onProductSelectChange(ev) {
        const productId = parseInt(ev.target.value);
        if (productId) {
            this.onProductSelect(productId);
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
    
    hasExistingQCData(productId) {
        // Check if product has prefilled data (from initEditMode or previous load)
        const productData = this.state.productData[productId];
        
        if (!productData) return false;
        
        // Check if samples have _existingId (marker for prefilled data)
        if (productData.samples && productData.samples.length > 0) {
            const hasExistingId = productData.samples.some(s => s._existingId);
            if (hasExistingId) return true;
        }
        
        // Check if data was already loaded from existingQCData
        if (this.state.existingQCData && this.state.existingQCData.products) {
            const product = this.state.products.find(p => p.id === productId);
            if (product) {
                const hasInExistingData = this.state.existingQCData.products.some(
                    p => p.product_id === product.product_id
                );
                if (hasInExistingData) return true;
            }
        }
        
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
                
                // Prefill this product only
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
        // if (this.state.currentProductId) {
        //     this.state.currentProductId = null;
        // } else if (this.state.selectedPickingId) {
        //     this.state.selectedPickingId = null;
        //     this.state.products = [];
        // } else {
        //     this.qcService.goBack();
        // }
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
        // const minSamples = product.min_samples || 1;
        const minSamples = 1;
        const samples = [];
        
        for (let i = 0; i < minSamples; i++) {
            samples.push(this.createEmptySample(i + 1, product.parameters));
        }
        
        this.state.productData[product.id] = {
            samples,
            acceptance: 'pending',
            rejection: null,
        };
    }
    
    createEmptySample(sampleNumber, parameters) {
        const measurements = {};
        parameters.forEach(param => {
            measurements[param.id] = {
                values: [{ value: '', uom_id: param.allowed_uoms?.[0]?.id || null, sequence: 1 }]
            };
        });
        
        return {
            _uid: `sample_${Date.now()}_${Math.random()}`,  // Unique ID for OWL tracking
            sampleNumber,
            measurements,
            note: '',
            files: [],
            existingPhotos: [],
        };
    }
    
    // ============================================================
    // SAMPLE ACTIONS
    // ============================================================
    
    addSample(productId) {
        const productData = this.state.productData[productId];
        const product = this.state.products.find(p => p.id === productId);
        
        if (!productData || !product) return;
        
        const newSampleNumber = productData.samples.length + 1;
        productData.samples.push(this.createEmptySample(newSampleNumber, product.parameters));
    }
    
    removeSample(productId, sampleIndex) {
        const productData = this.state.productData[productId];
        if (!productData || productData.samples.length <= 1) return;
        
        // Track deleted sample ID if in edit mode
        const existingId = this.state.existingSampleIds[productId]?.[sampleIndex + 1];
        if (existingId) {
            this.state.deletedSampleIds.push(existingId);
        }
        
        productData.samples.splice(sampleIndex, 1);
        
        // Renumber remaining samples
        productData.samples.forEach((sample, idx) => {
            sample.sampleNumber = idx + 1;
        });
    }
    
    updateMeasurement(productId, sampleIndex, paramId, valueIndex, value, uomId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        if (!sample.measurements[paramId]) {
            sample.measurements[paramId] = { values: [] };
        }
        
        sample.measurements[paramId].values[valueIndex] = {
            value,
            uom_id: uomId,
            sequence: valueIndex + 1,
        };
    }
    
    addMeasurementValue(productId, sampleIndex, paramId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        if (!sample.measurements[paramId]) {
            sample.measurements[paramId] = { values: [] };
        }
        
        const values = sample.measurements[paramId].values;
        values.push({
            value: '',
            uom_id: values[0]?.uom_id || null,
            sequence: values.length + 1,
        });
    }
    
    removeMeasurementValue(productId, sampleIndex, paramId, valueIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        const values = sample.measurements[paramId]?.values;
        if (!values || values.length <= 1) return;
        
        values.splice(valueIndex, 1);
        
        // Update sequences
        values.forEach((v, idx) => {
            v.sequence = idx + 1;
        });
    }
    
    updateSampleNote(productId, sampleIndex, note) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (sample) {
            sample.note = note;
        }
    }
    
    // Sample event handlers (called from template)
    onAddSample(productId) {
        const productData = this.state.productData[productId];
        const product = this.state.products.find(p => p.id === productId);
        
        if (!productData || !product) return;
        
        const newSampleNumber = productData.samples.length + 1;
        productData.samples.push(this.createEmptySample(newSampleNumber, product.parameters));
    }
    
    onRemoveSample(productId, sampleUid) {
        const productData = this.state.productData[productId];
        if (!productData) return;
        
        const product = this.state.products.find(p => p.id === productId);
        // const minSamples = product?.min_samples || 1;
        const minSamples = 1;
        
        if (productData.samples.length <= minSamples) {
            this.qcService.showWarning(`Minimal ${minSamples} sampel diperlukan`);
            return;
        }
        
        // Find the sample to delete by _uid
        const sampleToDelete = productData.samples.find(s => s._uid === sampleUid);
        if (!sampleToDelete) return;
        
        // Track for deletion in edit mode (if sample was from server)
        if (sampleToDelete._existingId) {
            this.state.deletedSampleIds.push(sampleToDelete._existingId);
        }
        
        // Remove the sample by filtering out the _uid
        productData.samples = productData.samples.filter(s => s._uid !== sampleUid);
        
        // Renumber remaining samples for display
        productData.samples.forEach((sample, idx) => {
            sample.sampleNumber = idx + 1;
        });
    }
    
    onMeasurementChange(productId, sampleIndex, paramId, valueIndex, value, uomId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        if (!sample.measurements[paramId]) {
            sample.measurements[paramId] = { values: [] };
        }
        
        sample.measurements[paramId].values[valueIndex] = {
            value: String(value),  // Keep as string to allow decimal input like "1." or "1.5"
            uom_id: uomId,
            sequence: valueIndex + 1,
        };
    }
    
    onAddMeasurementValue(productId, sampleIndex, paramId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        const currentValues = sample.measurements[paramId]?.values || [];
        const newValue = {
            value: '',
            uom_id: currentValues[0]?.uom_id || null,
            sequence: currentValues.length + 1,
        };
        
        // Create new array to trigger reactivity
        sample.measurements[paramId] = { 
            values: [...currentValues, newValue]
        };
    }
    
    onRemoveMeasurementValue(productId, sampleIndex, paramId, valueIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        const currentValues = sample?.measurements[paramId]?.values;
        
        if (!currentValues || currentValues.length <= 1) return;
        
        // Create new array without the removed value to trigger reactivity
        const newValues = currentValues.filter((_, idx) => idx !== valueIndex);
        newValues.forEach((v, idx) => v.sequence = idx + 1);
        
        sample.measurements[paramId] = { values: newValues };
    }
    
    onNoteChange(productId, sampleIndex, note) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (sample) {
            sample.note = note;
        }
    }
    
    // ============================================================
    // FILE ACTIONS
    // ============================================================
    
    addFiles(productId, sampleIndex, files) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        sample.files = [...sample.files, ...Array.from(files)];
    }
    
    removeFile(productId, sampleIndex, fileIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (!sample) return;
        
        sample.files.splice(fileIndex, 1);
    }
    
    onFilesAdd(productId, sampleIndex, files) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (sample) {
            sample.files = [...sample.files, ...Array.from(files)];
        }
    }
    
    onFileRemove(productId, sampleIndex, fileIndex) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (sample) {
            // Create new array to trigger reactivity
            sample.files = sample.files.filter((_, idx) => idx !== fileIndex);
        }
    }
    
    onExistingPhotoRemove(productId, sampleIndex, photoId) {
        const sample = this.state.productData[productId]?.samples[sampleIndex];
        if (sample) {
            // Remove from existingPhotos - backend will only copy the kept ones
            // No need to track deletedPhotoIds because edit mode creates NEW samples
            sample.existingPhotos = sample.existingPhotos.filter(p => p.id !== photoId);
        }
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
            // Find reason name from rejectReasons
            const reason = this.state.rejectReasons.find(r => r.id === rejectionData.qc_reject_reason_id);
            
            productData.acceptance = 'rejected';
            productData.rejection = {
                ...rejectionData,
                reason_name: reason ? reason.name : 'Unknown',
            };
        }
        
        this.state.showRejectionModal = false;
        this.state.rejectionModalProductId = null;
        
        // Auto-scroll to acceptance section after rejection
        this.scrollToAcceptanceSection(productId);
    }
    
    scrollToAcceptanceSection(productId) {
        // Wait for modal close animation and DOM update, then scroll
        setTimeout(() => {
            const element = document.getElementById(`acceptance-section-${productId}`);
            if (element) {
                element.scrollIntoView({ 
                    behavior: 'smooth', 
                    block: 'center'
                });
            }
        }, 150);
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
    
    async submitProduct() {
        const productId = this.state.currentProductId;
        const productData = this.state.productData[productId];
        const product = this.state.products.find(p => p.id === productId);
        
        if (!productData || !product) return;
        
        // Validate acceptance state (must accept or reject first)
        if (productData.acceptance === 'pending') {
            this.qcService.showError('Mohon tentukan apakah barang diterima atau ditolak');
            return;
        }
        
        // Validate measurements
        const validation = this.qcService.validateMeasurements(productData);
        if (!validation.valid) {
            validation.errors.forEach(e => this.qcService.showError(e));
            return;
        }
        
        // Validate rejection data if rejected
        if (productData.acceptance === 'rejected' && productData.rejection) {
            const rejValidation = this.qcService.validateRejection(
                productData.rejection, 
                product.qty
            );
            if (!rejValidation.valid) {
                rejValidation.errors.forEach(e => this.qcService.showError(e));
                return;
            }
        }
        
        // Double-check rejection data exists if status is rejected
        if (productData.acceptance === 'rejected' && !productData.rejection) {
            this.qcService.showError('Data penolakan tidak lengkap. Mohon ulangi proses penolakan.');
            return;
        }
        
        this.state.isSubmitting = true;
        this.state.errorMessage = '';
        
        try {
            // Upload photos first
            const samplesWithAttachments = await this.uploadAllPhotos(productId, product.product_name);
            
            // Build payload
            const payload = {
                picking_id: this.state.selectedPickingId,
                product_data: {
                    move_id: productId,
                    product_id: product.product_id,
                    samples: samplesWithAttachments,
                    rejection: productData.rejection,
                },
                edit_mode: this.state.mode === 'edit' || this.state.existingQCData !== null,
                deleted_sample_ids: this.state.deletedSampleIds,
                change_reason: this.state.changeReason,
            };
            
            // Submit
            await this.qcService.submitQC(payload);
            
            // Success handling
            this.handleSubmitSuccess(productId);
            
        } catch (error) {
            this.state.errorMessage = error.message;
            setTimeout(() => {
                this.state.errorMessage = '';
            }, 2000);
        } finally {
            this.state.isSubmitting = false;
        }
    }
    
    async uploadAllPhotos(productId, productName) {
        const productData = this.state.productData[productId];
        const results = [];
        
        for (const sample of productData.samples) {
            let attachmentIds = [];
            
            if (sample.files.length > 0) {
                attachmentIds = await this.qcService.uploadPhotos(
                    this.state.selectedPickingId,
                    `${productName} - Sampel #${sample.sampleNumber}`,
                    sample.files
                );
            }
            
            // Transform measurements from {paramId: {values: [...]}} to {paramId: [...]}
            const transformedMeasurements = {};
            for (const [paramId, paramData] of Object.entries(sample.measurements)) {
                // Convert values array and parse strings to floats for backend
                transformedMeasurements[paramId] = (paramData.values || []).map(v => ({
                    value: parseFloat(v.value) || 0,  // Convert string to float
                    uom_id: v.uom_id,
                    sequence: v.sequence,
                }));
            }
            
            results.push({
                sample_number: sample.sampleNumber,
                note: sample.note,
                attachment_ids: attachmentIds,
                existing_attachment_ids: sample.existingPhotos.map(p => p.id),
                measurements: transformedMeasurements,  // Use transformed structure
            });
        }
        
        return results;
    }
    
    handleSubmitSuccess(productId) {
        this.state.successMessage = 'Data QC berhasil disimpan!';
        
        // Desktop mode: Redirect to receipt form after success
        if (this.state.layoutMode === 'desktop' && this.state.selectedPickingId) {
            window.location.href = `/web#id=${this.state.selectedPickingId}&model=stock.picking&view_type=form`;
            return; // Exit early, don't do mobile logic
        }
        
        // Mobile mode logic:
        // Remove product from list
        this.state.products = this.state.products.filter(p => p.id !== productId);
        delete this.state.productData[productId];
        
        // Clear current selection
        this.state.currentProductId = null;
        this.state.changeReason = '';
        this.state.deletedSampleIds = [];
        
        // If no more products, reload pickings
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
    
    get filteredPickings() {
        const term = this.state.pickingSearchTerm.toLowerCase();
        if (!term) return this.state.pickings;
        
        return this.state.pickings.filter(p => 
            p.name.toLowerCase().includes(term) ||
            p.origin?.toLowerCase().includes(term) ||
            p.partner_name?.toLowerCase().includes(term)
        );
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

    get formattedState() {
        return JSON.stringify(this.state, null, 2);
    }
    
    get headerTitle() {
        if (this.state.mode === 'edit') {
            return 'Edit Quality Control Result';
        }
        return 'Quality Control Form';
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

// Register as client action
registry.category("actions").add("qc_form_owl", QCFormComponent);

