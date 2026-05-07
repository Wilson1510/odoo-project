/** @odoo-module **/

import { rpc } from "@web/core/network/rpc";
import { registry } from "@web/core/registry";

/**
 * QC Service
 * 
 * Provides centralized business logic for QC Form operations.
 * Replaces: api.js, parts of submission-handler.js
 *
 * Odoo 19+: the `rpc` service was removed — use `@web/core/network/rpc`.
 */
export const qcService = {
    dependencies: ["notification", "action"],

    start(env, { notification, action }) {
        
        // ============================================================
        // DATA FETCHING
        // ============================================================
        
        /**
         * Get list of pickings available for QC
         * @param {string} mode - 'create' or 'edit'
         * @returns {Promise<Array>} List of picking data
         */
        async function getPickings(mode = 'create') {
            try {
                const result = await rpc('/qc/api/pickings', { mode });
                if (result.status === 'success') {
                    return result.data;
                }
                throw new Error(result.message || 'Failed to load pickings');
            } catch (error) {
                notification.add(`Error loading pickings: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        /**
         * Get products for a specific picking
         * @param {number} pickingId - Picking ID
         * @param {string} mode - 'create' or 'edit'
         * @returns {Promise<Array>} List of product data with parameters
         */
        async function getProducts(pickingId, mode = 'create') {
            try {
                const result = await rpc(`/qc/api/picking/${pickingId}/products`, { mode });
                if (result.status === 'success') {
                    return result.data;
                }
                throw new Error(result.message || 'Failed to load products');
            } catch (error) {
                notification.add(`Error loading products: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        /**
         * Get rejection reasons for dropdown
         * @returns {Promise<Array>} List of rejection reasons
         */
        async function getRejectReasons() {
            try {
                const result = await rpc('/qc/api/reject_reasons');
                if (result.status === 'success') {
                    return result.data;
                }
                throw new Error(result.message || 'Failed to load reject reasons');
            } catch (error) {
                notification.add(`Error loading reject reasons: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        /**
         * Get existing QC data for a product (edit mode)
         * @param {number} pickingId - Picking ID
         * @param {number} productId - Product ID
         * @returns {Promise<Object|null>} Product QC data or null
         */
        async function getProductQCData(pickingId, productId) {
            try {
                const result = await rpc(
                    `/qc/api/picking/${pickingId}/product/${productId}/qc_data`
                );
                if (result.status === 'success') {
                    return result.data;
                }
                throw new Error(result.message || 'Failed to load product QC data');
            } catch (error) {
                notification.add(`Error loading product QC data: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        /**
         * Get existing QC data for entire picking (edit mode)
         * @param {number} pickingId - Picking ID
         * @returns {Promise<Object|null>} Complete QC data or null
         */
        async function getExistingQCData(pickingId) {
            try {
                const result = await rpc(`/qc/api/picking/${pickingId}/qc_data`);
                if (result.status === 'success') {
                    return result.data;
                }
                return null; // No QC data exists
            } catch (error) {
                console.error('Error loading existing QC data:', error);
                return null;
            }
        }
        
        /**
         * Get attachment data for existing photos
         * @param {Array<number>} attachmentIds - Attachment IDs
         * @returns {Promise<Array>} Attachment data
         */
        async function getAttachments(attachmentIds) {
            if (!attachmentIds || attachmentIds.length === 0) {
                return [];
            }
            
            try {
                const result = await rpc('/qc/api/get_attachments', {
                    attachment_ids: attachmentIds
                });
                if (result.status === 'success') {
                    return result.data;
                }
                throw new Error(result.message || 'Failed to load attachments');
            } catch (error) {
                notification.add(`Error loading attachments: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        // ============================================================
        // FILE HANDLING
        // ============================================================
        
        /**
         * Convert File to base64 string
         * @param {File} file - File object
         * @returns {Promise<string>} Base64 encoded string
         */
        function fileToBase64(file) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
        }
        
        /**
         * Upload photos as attachments
         * @param {number} pickingId - Picking ID
         * @param {string} productName - Product name for description
         * @param {Array<File>} files - Files to upload
         * @returns {Promise<Array<number>>} Created attachment IDs
         */
        async function uploadPhotos(pickingId, productName, files) {
            if (!files || files.length === 0) {
                return [];
            }
            
            const attachments = [];
            
            for (const file of files) {
                try {
                    const base64Data = await fileToBase64(file);
                    const base64Content = base64Data.split(',')[1];
                    
                    attachments.push({
                        name: file.name,
                        datas: base64Content,
                        res_model: 'stock.picking',
                        res_id: pickingId,
                        description: `QC Photo - ${productName}`,
                    });
                } catch (error) {
                    console.error('Error converting file to base64:', error);
                }
            }
            
            if (attachments.length === 0) {
                return [];
            }
            
            try {
                const result = await rpc('/qc/api/upload_photos', { attachments });
                if (result.status === 'success') {
                    return result.attachment_ids;
                }
                return [];
            } catch (error) {
                notification.add(`Error uploading photos: ${error.message}`, { 
                    type: 'warning' 
                });
                return [];
            }
        }
        
        // ============================================================
        // SUBMISSION
        // ============================================================
        
        /**
         * Submit QC data for a product
         * @param {Object} payload - Submission payload
         * @returns {Promise<Object>} Response
         */
        async function submitQC(payload) {
            try {
                const result = await rpc('/qc/api/submit', payload);
                
                if (result.status === 'success') {
                    notification.add(result.message || 'QC data submitted successfully', { 
                        type: 'success' 
                    });
                    return result;
                }
                
                throw new Error(result.message || 'Submission failed');
            } catch (error) {
                notification.add(`Error submitting QC data: ${error.message}`, { 
                    type: 'danger' 
                });
                throw error;
            }
        }
        
        // ============================================================
        // VALIDATION
        // ============================================================
        
        /**
         * Validate measurement data for a product
         * @param {Object} productData - Product data with samples
         * @returns {{valid: boolean, errors: string[]}}
         */
        function validateMeasurements(productData) {
            const errors = [];
            let emptyValueCount = 0;
            
            if (!productData.samples || productData.samples.length === 0) {
                errors.push('Minimal 1 sampel diperlukan');
                return { valid: false, errors };
            }
            
            productData.samples.forEach((sample, idx) => {
                const sampleNum = idx + 1;
                
                // Check measurements exist
                if (!sample.measurements || Object.keys(sample.measurements).length === 0) {
                    errors.push(`Sampel #${sampleNum}: Data pengukuran diperlukan`);
                    return; // Skip further validation for this sample
                }
                
                // Check each parameter's values
                Object.entries(sample.measurements).forEach(([paramId, measurement]) => {
                    const values = measurement.values || [];
                    
                    if (values.length === 0) {
                        emptyValueCount++;
                        return;
                    }
                    
                    // Check each value is not empty
                    values.forEach((val, valIdx) => {
                        if (!val.value || val.value === '' || val.value === null || val.value === undefined) {
                            emptyValueCount++;
                        }
                        if (!val.uom_id) {
                            emptyValueCount++;
                        }
                    });
                });
                
                // Check photos (at least 1 required)
                const hasNewPhotos = sample.files && sample.files.length > 0;
                const hasExistingPhotos = sample.existingPhotos && sample.existingPhotos.length > 0;
                
                if (!hasNewPhotos && !hasExistingPhotos) {
                    errors.push(`Sampel #${sampleNum}: Minimal 1 foto diperlukan`);
                }
            });
            
            // Add summary error for empty values
            if (emptyValueCount > 0) {
                errors.push(`Ada ${emptyValueCount} input nilai yang belum diisi. Silakan lengkapi semua nilai pengukuran atau hapus baris yang tidak digunakan.`);
            }
            
            return {
                valid: errors.length === 0,
                errors
            };
        }
        
        /**
         * Validate rejection data
         * @param {Object} rejection - Rejection data
         * @param {number} maxQty - Maximum allowed quantity
         * @returns {{valid: boolean, errors: string[]}}
         */
        function validateRejection(rejection, maxQty) {
            const errors = [];
            
            if (!rejection) {
                return { valid: true, errors };
            }
            
            if (!rejection.qc_reject_reason_id) {
                errors.push('Alasan penolakan diperlukan');
            }
            
            if (!rejection.qty_rejected || rejection.qty_rejected <= 0) {
                errors.push('Jumlah ditolak harus lebih dari 0');
            }
            
            if (rejection.qty_rejected > maxQty) {
                errors.push(`Jumlah ditolak tidak boleh melebihi ${maxQty}`);
            }
            
            return {
                valid: errors.length === 0,
                errors
            };
        }
        
        // ============================================================
        // NOTIFICATIONS
        // ============================================================
        
        function showSuccess(message) {
            notification.add(message, { type: 'success' });
        }
        
        function showError(message) {
            notification.add(message, { type: 'danger' });
        }
        
        function showWarning(message) {
            notification.add(message, { type: 'warning' });
        }
        
        function showInfo(message) {
            notification.add(message, { type: 'info' });
        }
        
        // ============================================================
        // NAVIGATION
        // ============================================================
        
        function navigateToRecord(model, resId) {
            action.doAction({
                type: 'ir.actions.act_window',
                res_model: model,
                res_id: resId,
                views: [[false, 'form']],
                target: 'current',
            });
        }
        
        function navigateToUrl(url) {
            window.location.href = url;
        }
        
        function goBack() {
            window.history.back();
        }
        
        // ============================================================
        // RETURN SERVICE INTERFACE
        // ============================================================
        
        return {
            // Data fetching
            getPickings,
            getProducts,
            getRejectReasons,
            getProductQCData,
            getExistingQCData,
            getAttachments,
            
            // File handling
            fileToBase64,
            uploadPhotos,
            
            // Submission
            submitQC,
            
            // Validation
            validateMeasurements,
            validateRejection,
            
            // Notifications
            showSuccess,
            showError,
            showWarning,
            showInfo,
            
            // Navigation
            navigateToRecord,
            navigateToUrl,
            goBack,
        };
    },
};

// Register service
registry.category("services").add("qc", qcService);

