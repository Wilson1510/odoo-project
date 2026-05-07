/** @odoo-module **/

export const QC_EDIT_PICKING_ID_KEY = "qc_edit_picking_id";
export const QC_EDIT_LAYOUT_MODE_KEY = "qc_edit_layout_mode";

export function readInitialLayoutMode(action) {
    if (action?.context?.layout_mode) {
        return action.context.layout_mode;
    }
    return sessionStorage.getItem(QC_EDIT_LAYOUT_MODE_KEY) || "mobile";
}

export function persistQcEditSessionToStorage(pickingId, layoutMode) {
    sessionStorage.setItem(QC_EDIT_PICKING_ID_KEY, String(pickingId));
    sessionStorage.setItem(QC_EDIT_LAYOUT_MODE_KEY, layoutMode);
}

function clearStoredQcEditSession() {
    sessionStorage.removeItem(QC_EDIT_PICKING_ID_KEY);
    sessionStorage.removeItem(QC_EDIT_LAYOUT_MODE_KEY);
}

export async function restoreQcEditSessionFromRefreshIfNeeded(props, fetchExistingQCData) {
    const savedPickingId = sessionStorage.getItem(QC_EDIT_PICKING_ID_KEY);

    const isFreshMobileAction =
        props.action?.context?.layout_mode === "mobile" && !props.action?.context?.edit_mode;

    if (isFreshMobileAction) {
        clearStoredQcEditSession();
        return;
    }

    if (!savedPickingId || props.action?.context?.qc_data) {
        return;
    }

    try {
        const pickingId = parseInt(savedPickingId, 10);
        const qcData = await fetchExistingQCData(pickingId);

        if (!qcData) {
            clearStoredQcEditSession();
            return;
        }

        if (!props.action) {
            props.action = {};
        }
        if (!props.action.context) {
            props.action.context = {};
        }

        const savedLayoutMode = sessionStorage.getItem(QC_EDIT_LAYOUT_MODE_KEY);

        props.action.context.edit_mode = true;
        props.action.context.picking_id = pickingId;
        props.action.context.qc_data = qcData;
        props.action.context.layout_mode = savedLayoutMode || "desktop";
    } catch (error) {
        console.error("Failed to restore edit session:", error);
        clearStoredQcEditSession();
    }
}
