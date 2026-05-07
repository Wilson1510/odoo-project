/** @odoo-module **/

import { Component, useState, useRef } from "@odoo/owl";

export class PhotoUploader extends Component {
    static template = "cus_quality_control.PhotoUploader";
    
    static props = {
        label: { type: String, optional: true },
        sampleIndex: { type: Number },
        files: { type: Array, optional: true },
        existingPhotos: { type: Array, optional: true },
        onPhotoAdd: { type: Function },
        onPhotoRemove: { type: Function, optional: true },
        onExistingPhotoRemove: { type: Function, optional: true },
    };
    
    static defaultProps = {
        label: "Tambah Foto",
        files: [],
        existingPhotos: [],
    };
    
    setup() {
        this.state = useState({
            showModal: false,
        });
        this.cameraInputRef = useRef("cameraInput");
        this.galleryInputRef = useRef("galleryInput");
    }
    
    showPhotoModal() {
        this.state.showModal = true;
    }
    
    hidePhotoModal() {
        this.state.showModal = false;
    }
    
    onCameraSelect() {
        this.hidePhotoModal();
        if (this.cameraInputRef.el) {
            this.cameraInputRef.el.click();
        }
    }
    
    onGallerySelect() {
        this.hidePhotoModal();
        if (this.galleryInputRef.el) {
            this.galleryInputRef.el.click();
        }
    }
    
    onFileChange(ev) {
        const files = Array.from(ev.target.files || []);
        
        if (files.length > 0) {
            // Notify parent with all files
            files.forEach(file => {
                this.props.onPhotoAdd(file);
            });
        }
        
        // Reset input to allow selecting same file again
        ev.target.value = '';
    }
    
    get hasPhotos() {
        return (this.props.files && this.props.files.length > 0) || 
               (this.props.existingPhotos && this.props.existingPhotos.length > 0);
    }
    
    get allPhotos() {
        const existing = (this.props.existingPhotos || []).map(photo => ({
            isNew: false,
            url: photo.url,
            id: photo.id,
            name: photo.name,
        }));
        
        const newFiles = (this.props.files || []).map(file => ({
            isNew: true,
            url: URL.createObjectURL(file),
            file: file,
            name: file.name,
        }));
        
        return [...existing, ...newFiles];
    }
    
    getFileUrl(file) {
        // If file is a File object (new upload), create object URL
        if (file instanceof File) {
            return URL.createObjectURL(file);
        }
        // If file is an object with url property (from server), use that
        if (file && file.url) {
            return file.url;
        }
        // If file is a string (URL), use directly
        if (typeof file === 'string') {
            return file;
        }
        return '';
    }
    
    isNewFile(file) {
        // Check if file is a new upload (File object) vs existing (object/string)
        return file instanceof File;
    }
    
    removeFile(allPhotosIndex) {
        // Convert index from allPhotos array to files array
        // allPhotos = [...existingPhotos, ...newFiles]
        // So newFile index = allPhotosIndex - existingPhotos.length
        const existingCount = (this.props.existingPhotos || []).length;
        const fileIndex = allPhotosIndex - existingCount;
        
        if (this.props.onPhotoRemove && fileIndex >= 0) {
            this.props.onPhotoRemove(fileIndex);
        }
    }
    
    removeExistingPhoto(photoId) {
        if (this.props.onExistingPhotoRemove) {
            this.props.onExistingPhotoRemove(photoId);
        }
    }
}

