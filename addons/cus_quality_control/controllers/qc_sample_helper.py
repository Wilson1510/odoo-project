from odoo.http import request
from odoo.exceptions import UserError


def get_existing_qc_data(picking_id):
    """Load existing QC data for a picking.

    Only loads ACTIVE samples (current version) for editing.
    Amended samples are history and should not be editable.
    """
    StockPicking = request.env['stock.picking']
    QualityCheckSample = request.env['cus.quality.check.sample']
    StockMove = request.env['stock.move']

    picking = StockPicking.browse(picking_id)
    if not picking.exists() or not picking.cus_quality_control:
        return None

    # Get ACTIVE samples only (current version for editing)
    samples = QualityCheckSample.search([
        ('picking_id', '=', picking_id),
        ('sample_status', '=', 'active')  # Only active samples!
    ], order='product_id, sample_number')

    if not samples:
        return None

    # Group samples by product
    products_data = {}

    for sample in samples:
        product_id = sample.product_id.id

        if product_id not in products_data:
            # Find the move for this product
            move = StockMove.search([
                ('picking_id', '=', picking_id),
                ('product_id', '=', product_id)
            ], limit=1)

            products_data[product_id] = {
                'move_id': move.id if move else None,
                'product_id': product_id,
                'product_name': sample.product_id.display_name,
                'qty': move.product_uom_qty if move else 0,
                'uom': move.product_uom.name if move else '',
                'samples': [],
                'rejection': None
            }

        # Check if this is a rejection record
        if sample.qc_reject_reason_id:
            # This is a rejection record, not a measurement sample
            products_data[product_id]['rejection'] = {
                'sample_id': sample.id,
                'qc_reject_reason_id': sample.qc_reject_reason_id.id,
                'reason_name': sample.qc_reject_reason_id.name,
                'notes': sample.notes or '',
                'qty_rejected': sample.qty_rejected or 0
            }
            continue  # Skip to next sample

        # This is a measurement sample
        # Get measurements for this sample (with multiple values)
        measurements = {}
        parameters = []

        for line in sample.line_ids:
            point_id = line.check_id.point_id.id

            # Collect all values for this parameter
            values = []
            for value_rec in line.value_ids.sorted('sequence'):
                values.append({
                    'value': value_rec.value,
                    'uom_id': value_rec.uom_id.id if value_rec.uom_id else None,
                    'sequence': value_rec.sequence
                })

            measurements[str(point_id)] = values

            # Collect parameter info
            if point_id not in [p['id'] for p in parameters]:
                parameters.append({
                    'id': point_id,
                    'name': line.check_id.point_id.title,
                    'unit': line.check_id.point_id.norm_unit,
                })

        # Get attachment IDs
        attachment_ids = [att.id for att in sample.image_ids]

        products_data[product_id]['samples'].append({
            'sample_id': sample.id,  # Keep track for update
            'sample_number': sample.sample_number,
            'note': sample.notes or '',
            'measurements': measurements,
            'attachment_ids': attachment_ids,
        })

        # Add parameters if not exists
        if 'parameters' not in products_data[product_id]:
            products_data[product_id]['parameters'] = parameters

    # Rejection data already populated in the loop above
    # Each product now has rejection field set from quality.check.sample
    # where qc_reject_reason_id is not NULL

    result = {
        'picking_id': picking_id,
        'picking_name': picking.name,
        'origin': picking.origin,
        'partner_name': picking.partner_id.name,
        'products': list(products_data.values())
    }

    return result


def validate_submission_request(picking_id, product_data, edit_mode):
    """Validate submission request data.

    Returns:
        tuple: (picking, error_response)
            - picking: stock.picking record if valid
            - error_response: dict with error if invalid, None if valid
    """
    if not picking_id:
        return None, {'status': 'error', 'message': 'Picking ID is required'}

    if not product_data:
        return None, {'status': 'error', 'message': 'Product data is required'}

    picking = request.env['stock.picking'].browse(picking_id)

    if not picking.exists():
        return None, {'status': 'error', 'message': 'Picking not found'}

    # Validate: tidak boleh edit jika done
    if edit_mode and picking.state == 'done':
        return None, {
            'status': 'error',
            'message': 'Cannot edit QC result for completed receipt'
        }

    return picking, None


def process_measurement_samples(picking_id, product_id, samples, version=1):
    """Process measurement samples (create only - no update).

    In edit mode, old samples are already marked as 'amended'.
    We ALWAYS create NEW samples with new version, never update.

    Args:
        picking_id (int): Picking ID
        product_id (int): Product ID
        samples (list): List of sample data dicts
        version (int): Version number to assign to new samples
    """
    QualityCheckSample = request.env['cus.quality.check.sample']
    QualityCheckSampleLine = request.env['cus.quality.check.sample.line']
    QualityCheck = request.env['quality.check']
    Attachment = request.env['ir.attachment']

    created_samples = []

    # CREATE all samples (no update logic needed)
    for sample_data in samples:
        sample_number = sample_data.get('sample_number')
        sample_note = sample_data.get('note', '')

        sample = QualityCheckSample.create({
            'picking_id': picking_id,
            'product_id': product_id,
            'sample_number': sample_number,
            'notes': sample_note,
            'qc_reject_reason_id': False,
            'sample_status': 'active',
            'version': version,
        })
        created_samples.append((sample_data, sample))

    # Process attachments and measurements for all created samples
    for sample_data, sample in created_samples:
        attachment_ids = sample_data.get('attachment_ids', [])
        existing_attachment_ids = sample_data.get(
            'existing_attachment_ids', []
        )
        measurements = sample_data.get('measurements', {})

        # Handle NEW uploaded attachments
        if attachment_ids:
            Attachment.browse(attachment_ids).write({
                'res_model': 'cus.quality.check.sample',
                'res_id': sample.id,
            })

        # Handle EXISTING attachments (copy from old sample)
        # This preserves images when user doesn't change them
        if existing_attachment_ids:
            for old_attachment_id in existing_attachment_ids:
                old_attachment = Attachment.browse(old_attachment_id)
                if old_attachment.exists():
                    # Copy attachment to new sample
                    old_attachment.copy({
                        'res_model': 'cus.quality.check.sample',
                        'res_id': sample.id,
                    })

        # Create measurement lines with multiple values
        for point_id_str, param_data in measurements.items():
            point_id = int(point_id_str)

            quality_check = QualityCheck.search([
                ('picking_id', '=', picking_id),
                ('product_id', '=', product_id),
                ('point_id', '=', point_id),
            ], limit=1)

            if quality_check:
                # Create the sample line
                sample_line = QualityCheckSampleLine.create({
                    'sample_id': sample.id,
                    'check_id': quality_check.id,
                })

                # Create multiple values for this line
                # param_data is now directly an array of values
                values_data = param_data if isinstance(param_data, list) else []
                for value_item in values_data:
                    QualityCheckSampleLineValue = request.env[
                        'cus.quality.check.sample.line.value'
                    ]
                    QualityCheckSampleLineValue.create({
                        'sample_line_id': sample_line.id,
                        'value': float(value_item.get('value', 0)),
                        'uom_id': value_item.get('uom_id') or False,
                        'sequence': value_item.get('sequence', 10),
                    })


def process_rejection_data(picking_id, product_id, rejection, version=1):
    """Process rejection data (create only - no update/delete).

    In edit mode, old rejection is already marked as 'amended'.
    We create NEW rejection record if user wants rejection.

    Args:
        picking_id (int): Picking ID
        product_id (int): Product ID
        rejection (dict): Rejection data or None
        version (int): Version number for new rejection
    """
    QualityCheckSample = request.env['cus.quality.check.sample']

    if rejection and rejection.get('qc_reject_reason_id'):
        # User wants rejection - CREATE new record
        # Find next sample_number based on measurement samples
        max_sample = QualityCheckSample.search([
            ('picking_id', '=', picking_id),
            ('product_id', '=', product_id),
            ('qc_reject_reason_id', '=', False),
            ('sample_status', '=', 'active')  # Only active samples
        ], order='sample_number desc', limit=1)

        next_sample_number = max_sample.sample_number + 1 if max_sample else 1

        QualityCheckSample.create({
            'picking_id': picking_id,
            'product_id': product_id,
            'sample_number': next_sample_number,
            'qc_reject_reason_id': rejection['qc_reject_reason_id'],
            'notes': rejection.get('notes', ''),
            'qty_rejected': rejection.get('qty_rejected', 0),
            'sample_status': 'active',
            'version': version,
        })

    # Note: If user removes rejection, old rejection is already 'amended'
    # No need to delete - it's preserved as history


def assign_lot_names(picking_id, product_id):
    """Assign lot names based on QC measurements."""
    product = request.env['product.product'].browse(product_id)

    if not product.tracking or product.tracking == 'none':
        return

    QualityCheck = request.env['quality.check']
    StockMoveLine = request.env['stock.move.line']

    # Get quality checks for this product
    quality_checks = QualityCheck.search([
        ('picking_id', '=', picking_id),
        ('product_id', '=', product_id),
    ])

    if not quality_checks:
        return

    # Find parameter for lot naming
    lot_check = quality_checks.filtered(
        lambda qc: qc.point_id.title in ['Tebal', 'Thickness', 'Ketebalan']
    )

    qc_name = lot_check[0].name

    # Find move.lines for this product
    move_lines = StockMoveLine.search([
        ('picking_id', '=', picking_id),
        ('product_id', '=', product_id),
    ])

    if not move_lines:
        return

    # Generate lot name
    lot_name = f"L-{product.default_code}-{qc_name}"

    # Check for naming conflict
    existing_lines = StockMoveLine.search([
        ('lot_name', '=', lot_name),
        ('id', 'not in', move_lines.ids)
    ], limit=3)

    if existing_lines:
        usage_info = []
        for ml in existing_lines:
            usage_info.append(f"Picking: {ml.picking_id.name}")

        usage_str = ', '.join(usage_info)
        raise UserError(
            f"Lot name '{lot_name}' already exists. Used in: {usage_str}"
        )

    # Assign lot_name to all move.lines
    move_lines.write({'lot_name': lot_name})
