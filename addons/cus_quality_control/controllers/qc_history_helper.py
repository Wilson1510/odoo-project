# -*- coding: utf-8 -*-
"""Helper module for QC History HTML generation.

This module uses the status field in quality.check.sample to track history.
No separate history model needed - leverage Odoo's built-in audit fields.
"""
from odoo.http import request


def generate_quality_control_with_history(picking_id):
    """
    Generate quality_control HTML from database with history support.

    Uses sample status field ('active'/'amended') in quality.check.sample to
    track versions. Active = current, Amended = historical.

    Args:
        picking_id (int): Stock picking ID

    Returns:
        str: Complete HTML for quality_control field with history
    """
    QualityCheckSample = request.env['cus.quality.check.sample']
    StockMove = request.env['stock.move']

    # Get ACTIVE samples only for main display
    active_samples = QualityCheckSample.search([
        ('picking_id', '=', picking_id),
        ('sample_status', '=', 'active')
    ], order='product_id, sample_number')

    if not active_samples:
        return ''

    # Group ACTIVE samples by product
    products_data = {}

    for sample in active_samples:
        product_id = sample.product_id.id

        if product_id not in products_data:
            # Find the move for this product
            move = StockMove.search([
                ('picking_id', '=', picking_id),
                ('product_id', '=', product_id)
            ], limit=1)

            products_data[product_id] = {
                'product_id': product_id,
                'product_name': sample.product_id.display_name,
                'qty': move.product_uom_qty if move else 0,
                'uom': move.product_uom.name if move else '',
                'parameters': [],
                'samples': [],
                'rejection': None
            }

        # Check if this is a rejection record
        if sample.qc_reject_reason_id:
            products_data[product_id]['rejection'] = {
                'reason_name': sample.qc_reject_reason_id.name,
                'notes': sample.notes or '',
                'qty_rejected': sample.qty_rejected or 0
            }
            continue  # Skip to next sample

        # This is a measurement sample
        # Get measurements and parameters
        measurements = {}
        for line in sample.line_ids:
            point_id = line.check_id.point_id.id
            point_name = line.check_id.point_id.title
            point_unit = line.check_id.point_id.norm_unit

            # Collect all values for this parameter
            values = []
            for value_rec in line.value_ids.sorted('sequence'):
                values.append({
                    'value': value_rec.value,
                    'uom_id': value_rec.uom_id.id if value_rec.uom_id else None,
                    'sequence': value_rec.sequence,
                    'is_within_tolerance': value_rec.is_within_tolerance
                })
            measurements[point_id] = values

            # Add parameter if not exists
            param_ids = [
                p['id'] for p in products_data[product_id]['parameters']
            ]
            if point_id not in param_ids:
                products_data[product_id]['parameters'].append({
                    'id': point_id,
                    'name': point_name,
                    'unit': point_unit,
                })

        # Get attachment IDs
        attachment_ids = [att.id for att in sample.image_ids]

        products_data[product_id]['samples'].append({
            'sample_id': sample.id,  # Store sample ID for metadata lookup
            'sample_number': sample.sample_number,
            'note': sample.notes or '',
            'measurements': measurements,
            'attachment_ids': attachment_ids,
            'qc_status': sample.qc_status or False,
        })

    # Generate HTML for each product with expand/collapse styles
    html_parts = ['''
        <style>
            .toggle-cell {
                cursor: pointer;
                user-select: none;
            }
            .toggle-cell:hover {
                background-color: #f0f0f0;
            }
            .arrow {
                display: inline-block;
                width: 15px;
                text-align: center;
                margin-right: 5px;
                font-family: monospace;
            }
            .child-row.hidden {
                display: none;
            }
        </style>
        <div style="padding: 16px 24px;">
    ''']

    for product_id in sorted(products_data.keys()):
        data = products_data[product_id]

        # Get AMENDED samples for this product (historical versions)
        # Include both measurement AND rejection samples for complete history
        amended_samples = QualityCheckSample.search([
            ('picking_id', '=', picking_id),
            ('product_id', '=', product_id),
            ('sample_status', '=', 'amended')
        ], order='create_date desc')  # Latest amendments first

        # Group amended samples by version (create_date)
        amended_versions = _group_samples_by_version(amended_samples)

        # Generate product section with history
        html = _generate_product_section_with_history(
            data,
            amended_versions
        )
        html_parts.append(html)

    html_parts.append('</div>')

    return ''.join(html_parts)


def _group_samples_by_version(samples):
    """
    Group amended samples by version (based on create_date).
    Samples created in same batch belong to same version.

    Args:
        samples: Recordset of quality.check.sample (amended)

    Returns:
        list of dicts: [{version, samples, metadata}, ...]
    """
    if not samples:
        return []

    versions = []
    current_version = {
        'version': None,
        'samples': [],
        'create_date': None,
        'write_date': None,
        'created_by': None,
        'amended_by': None,
        'amendment_reason': None
    }

    for sample in samples.sorted(key=lambda s: s.create_date, reverse=True):
        # If same create_date, same version
        if current_version['create_date'] == sample.create_date:
            current_version['samples'].append(sample)
        else:
            # New version
            if current_version['samples']:
                versions.append(current_version)

            current_version = {
                'version': sample.version,
                'samples': [sample],
                'create_date': sample.create_date,
                'write_date': sample.write_date,
                'created_by': sample.create_uid.name,
                'amended_by': sample.write_uid.name if sample.write_uid else None,  # noqa: E501
                'amendment_reason': sample.amendment_reason or ''
            }

    # Add last version
    if current_version['samples']:
        versions.append(current_version)

    return versions


def _generate_product_section_with_history(data, amended_versions):
    """
    Generate HTML section for a product with current data and history.

    Args:
        data (dict): Current product data (active samples)
        amended_versions (list): List of version dicts with amended samples

    Returns:
        str: HTML string for product section
    """
    product_id = data['product_id']
    product_name = data['product_name']

    # Determine current version from active data
    # If there are amended versions, current version = max(amended) + 1
    if amended_versions:
        max_amended_version = max(v['version'] for v in amended_versions)
        current_version = max_amended_version + 1
    else:
        current_version = 1

    # Get changed_by from first sample's write_uid (all samples in same version) # noqa: E501
    if data['samples']:
        # Samples are already sample data dict, not records
        # We need to get actual records for metadata
        sample_ids = [
            s.get('sample_id') for s in data['samples'] if s.get('sample_id')
        ]

        if sample_ids:
            QualityCheckSample = request.env['cus.quality.check.sample']
            first_sample = QualityCheckSample.browse(sample_ids[0])
            changed_by = first_sample.write_uid.name if first_sample.write_uid else 'System'
            change_datetime_str = first_sample.create_date.strftime('%d %b %Y %H:%M') if first_sample.create_date else 'N/A'
        else:
            changed_by = 'System'
            change_datetime_str = 'N/A'
    else:
        changed_by = 'System'
        change_datetime_str = 'N/A'

    history_count = len(amended_versions)
    version_data = {
        'version': current_version,
        'changed_by': changed_by,
        'change_datetime': change_datetime_str
    }

    # Start product wrapper
    html = f'<div style="margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e5e7eb;" data-product-section="{product_id}">'

    # Product header with version badge and history button
    html += '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">'
    html += f'<h2 style="font-size: 16px; font-weight: 600; color: #111827; margin: 0;">{product_name}</h2>'

    html += '<div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">'
    # html += f'''
    #     <span style="background: #10b981; color: white; padding: 4px 12px; border-radius: 12px; font-size: 12px; font-weight: 600; white-space: nowrap;">
    #         ✓ TERBARU (v{current_version})
    #     </span>
    # '''

    # No button needed - will use details/summary below

    html += '</div></div>'

    # Current version section
    html += '<div class="qc-version-current">'
    # html += f'''
    #     <div style="background: #f0fdf4; border-left: 4px solid #10b981; padding: 8px 12px; margin-bottom: 8px; border-radius: 4px;">
    #         <span style="font-size: 13px; color: #047857;">
    #             <strong>Version {current_version}</strong> - Diubah oleh: <strong>{changed_by}</strong> pada {change_datetime_str}
    #         </span>
    #     </div>
    # '''

    # Measurements table (current version)
    html += _generate_measurements_table(data, version_data, is_current=True)

    # Rejection info
    if data['rejection']:
        html += _generate_rejection_info(
            data['rejection'], data.get('uom', '')
        )
    else:
        html += '<p style="margin: 8px 0 2px 0; font-size: 14px; color: #059669;">✅ Tidak ada catatan penolakan (OK)</p>'

    html += '</div>'  # End current version

    # History section with HTML5 details/summary (no JavaScript!)
    if history_count > 0:
        html += f'''
        <div class="amendment-history" style="margin-top: 16px; padding-top: 16px; border-top: 2px dashed #d1d5db; overflow-y: scroll; max-height: 300px;">
            <div style="margin-top: 12px;">
        '''

        for idx, version_data in enumerate(amended_versions):
            is_last = (idx == len(amended_versions) - 1)
            html += _generate_history_version_html(version_data, is_last)

        html += '''
            </div>
        </div>
        '''

    html += '</div>'  # End product section

    return html


def _generate_measurements_table(data, version_data, is_current=True):
    """Generate HTML table for measurements."""
    if not data['samples']:
        return ''

    bg_color = '#f3f4f6' if is_current else '#fef3c7'
    border_color = '#d1d5db' if is_current else '#fde68a'

    # html = '<h3 style="font-size: 14px; font-weight: 500; margin: 8px 0; color: #374151;">Hasil Pengukuran:</h3>'
    html = ''

    if not is_current:
        html += f'<h3 style="font-size: 14px; font-weight: 500; margin: 8px 0; color: #374151;">Alasan Amendment: {version_data["change_reason"]}</h3>'

    html += '<div style="overflow-x: auto; -webkit-overflow-scrolling: touch;">'
    html += '<table style="width: 100%; border-collapse: collapse; font-size: 14px; margin-bottom: 12px; min-width: 600px;">'

    # Table header
    html += f'<thead><tr style="background-color: {bg_color}; border-bottom: 2px solid {border_color};">'
    html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Sampel</th>'

    # for param in data['parameters']:
        # html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">{param["name"]}</th>'

    html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Attribute</th>'
    html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Nilai</th>'

    html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Keterangan</th>'
    html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Foto</th>'
    html += f'<th style="padding: 8px; text-align: center; font-weight: 600; color: #374151; border: 1px solid {border_color};">Status</th>'

    if version_data['version'] > 1:
        html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Terakhir Diamend</th>'
    else:
        html += f'<th style="padding: 8px; text-align: left; font-weight: 600; color: #374151; border: 1px solid {border_color};">Diinput Oleh/Pada</th>'
    html += '</tr></thead><tbody>'

    # Table rows with parent-child structure
    UomUom = request.env['uom.uom']

    for sample in data['samples']:
        sample_id = sample.get("sample_id", sample["sample_number"])
        sample_number = sample["sample_number"]

        #  PARENT ROW (collapsed by default)
        parent_row_style = f'border-bottom: 1px solid {border_color};'
        html += f'<tr class="parent-row" data-id="{sample_id}" '
        html += f'style="{parent_row_style}">'
        toggle_cell_style = (
            f'padding: 8px; color: #4b5563; '
            f'border: 1px solid {border_color}; vertical-align: top;'
        )
        html += f'<td class="toggle-cell" style="{toggle_cell_style}">'
        html += f'<span class="arrow">▸</span> {sample_number}</td>'

        # Show "Attribute" label in each parameter column
        attr_cell_style = (
            f'padding: 8px; border: 1px solid {border_color}; '
            f'font-weight: 600; color: #6b7280;'
        )
        html += f'<td style="{attr_cell_style}"></td>'
        html += f'<td style="{attr_cell_style}"></td>'

        # Note, Photos, Status (only in parent row)
        note = sample['note']
        note_color = '#d97706' if note else '#9ca3af'
        note_style_attr = 'font-style: italic;' if note else ''
        note_td_style = (
            f'padding: 8px; color: {note_color}; {note_style_attr} '
            f'border: 1px solid {border_color}; vertical-align: top;'
        )
        html += f'<td style="{note_td_style}">{note or "-"}</td>'

        # Photos
        photo_td_style = (
            f'padding: 8px; border: 1px solid {border_color}; '
            'vertical-align: top;'
        )
        html += f'<td style="{photo_td_style}">'
        if sample['attachment_ids']:
            html += '<div style="display: flex; flex-wrap: wrap; gap: 4px;">'
            for att_id in sample['attachment_ids']:
                img_src = f'/web/image/{att_id}'
                html += f'''
                    <img src="{img_src}"
                         class="qc-sample-photo"
                         onclick="openQCImage('{img_src}', event)"
                         title="Klik untuk memperbesar"
                         style="width: 70px; height: 70px; object-fit: cover; border: 1px solid #d1d5db; border-radius: 4px; cursor: pointer; transition: opacity 0.2s;"
                         onmouseover="this.style.opacity='0.8'"
                         onmouseout="this.style.opacity='1'"
                         alt="Sample Photo"/>
                '''
            html += '</div>'
        else:
            html += '<span style="color: #9ca3af;">-</span>'
        html += '</td>'

        # QC Status
        qc_status = sample.get('qc_status', False)
        badge_base = (
            'display: inline-block; padding: 4px 12px; '
            'border-radius: 12px; font-weight: 600; font-size: 12px;'
        )
        status_td_style = (
            f'padding: 8px; border: 1px solid {border_color}; '
            'text-align: center;'
        )
        if qc_status == 'pass':
            badge_full = f'{badge_base} background-color: #d1fae5; color: #065f46;'
            html += (
                f'<td style="{status_td_style}">'
                f'<span style="{badge_full}">✓ PASS</span></td>'
            )
        else:
            badge_full = f'{badge_base} background-color: #fee2e2; color: #991b1b;'
            html += (
                f'<td style="{status_td_style}">'
                f'<span style="{badge_full}">✗ FAIL</span></td>'
            )

        cell_style = f'padding: 8px; border: 1px solid {border_color};'
        # Combine name and datetime in one column
        combined_info = f'{version_data["changed_by"]}, {version_data["change_datetime"]}'
        html += f'<td style="{cell_style}">{combined_info}</td>'
        html += '</tr>'

        # CHILD ROWS (hidden by default)
        # First child row: Show parameter names
        child_row_style = f'border-bottom: 1px solid {border_color};'

        for param in data['parameters']:
            values_data = sample['measurements'].get(param['id'], [])
            UomUom = request.env['uom.uom']
            for val_item in values_data:
                val = round(val_item.get('value', 0), 2)
                uom_id = val_item.get('uom_id')
                if uom_id:
                    uom_name = UomUom.browse(uom_id).name
                    value_text = f"{val}{uom_name}"
                else:
                    value_text = str(val)

                html += (
                    f'<tr class="child-row hidden" data-member_id="{sample_id}" '
                    f'style="{child_row_style}">'
                )
                # Empty sampel column
                html += f'<td style="{cell_style}"></td>'

                # Show parameter names
                param_name_style = (
                    f'padding: 8px; border: 1px solid {border_color}; '
                    f'font-weight: 600; color: #374151;'
                )
                html += f'<td style="{param_name_style}">{param["name"]}</td>'
                html += f'<td style="{param_name_style}">{value_text}</td>'

                # Empty columns for Note, Photos, Status, etc
                html += f'<td style="{cell_style}"></td>'  # Note
                html += f'<td style="{cell_style}"></td>'  # Photos

                status = val_item['is_within_tolerance']
                if status:
                    badge_full = f'{badge_base} background-color: #d1fae5; color: #065f46;'
                    html += f'<td style="{status_td_style}"><span style="{badge_full}">✓ PASS</span></td>'
                else:
                    badge_full = f'{badge_base} background-color: #fee2e2; color: #991b1b;'
                    html += f'<td style="{status_td_style}"><span style="{badge_full}">✗ FAIL</span></td>'
                html += f'<td style="{cell_style}"></td>'  # Terakhir Diamend (empty for child rows)
                html += '</tr>'

    html += '</tbody></table></div>'

    return html


def _generate_rejection_info(rejection, uom=''):
    """Generate HTML for rejection info."""
    qty_rejected = rejection.get('qty_rejected', 0)
    reason_name = rejection['reason_name']
    notes = rejection.get('notes', '')

    if qty_rejected:
        rejection_text = f"{qty_rejected} {uom} ditolak: {reason_name}"
    else:
        rejection_text = f"Produk ditolak: {reason_name}"

    if notes:
        rejection_text += f" ({notes})"

    return f'<p style="margin: 8px 0 2px 0; font-size: 14px; color: #dc2626; font-weight: bold;">⚠️ {rejection_text}</p>'


def _generate_history_version_html(version_data, is_last=False):
    """
    Generate HTML for a historical version.

    Args:
        version_data (dict): {
            'version': int,
            'samples': [QualityCheckSample records],
            'created_by': str,
            'amended_by': str,
            'create_date': datetime,
            'amendment_reason': str
        }
        is_last (bool): Whether this is the last version in history
    """
    version = version_data['version']
    created_by = version_data['created_by']
    amended_by = version_data.get('amended_by', created_by)
    change_datetime = version_data['create_date']
    change_datetime_str = (
        change_datetime.strftime('%d %b %Y %H:%M') if change_datetime else 'N/A'
    )
    change_reason = (
        version_data.get('amendment_reason', '') or 'Tidak ada keterangan'
    )

    html = '<div style="margin-bottom: 16px; opacity: 0.75;">'
    # html += f'''
    #     <div style="background: #fef3c7; border-left: 4px solid #f59e0b;
    #          padding: 8px 12px; margin-bottom: 8px; border-radius: 4px;">
    #         <span style="font-size: 13px; color: #92400e;">
    #             <strong>Version {version} (AMENDED)</strong> -
    #             Diinput oleh: <strong>{created_by}</strong>,
    #             Diamend oleh: <strong>{amended_by}</strong> pada
    #             {change_datetime_str}
    #             <br/>
    #             <em style="font-size: 12px;">
    #             Alasan amendment: {change_reason}</em>
    #         </span>
    #     </div>
    # '''

    # Convert samples to data structure for table generation
    hist_data = _convert_samples_to_data_structure(version_data['samples'])
    version_data_info = {
        'version': version,
        'changed_by': amended_by,
        'change_datetime': change_datetime_str,
        'change_reason': change_reason
    }

    if hist_data:
        # Render measurement table
        html += _generate_measurements_table(
            hist_data, version_data_info, is_current=False
        )

        # Render rejection info if exists
        if hist_data.get('rejection'):
            html += _generate_rejection_info(
                hist_data['rejection'],
                hist_data.get('uom', '')
            )
        else:
            html += (
                '<p style="margin: 8px 0 2px 0; font-size: 14px; '
                'color: #059669; opacity: 0.7;">'
                '✅ Tidak ada catatan penolakan</p>'
            )
    else:
        html += (
            '<p style="color: #6b7280; font-size: 13px;">'
            'Data historis tidak tersedia</p>'
        )

    # Add separator line and extra margin if not the last version
    if not is_last:
        html += '<hr style="margin: 20px 0; border: none; border-top: 2px solid #d1d5db;">'

    html += '</div>'

    return html


def _convert_samples_to_data_structure(samples):
    """
    Convert QualityCheckSample records to data structure for table gen.

    Args:
        samples: Recordset of quality.check.sample

    Returns:
        dict: Data structure compatible with _generate_measurements_table
              and rejection display
    """
    if not samples:
        return None

    # Get first sample for product info
    first_sample = samples[0]

    data = {
        'product_id': first_sample.product_id.id,
        'product_name': first_sample.product_id.display_name,
        'parameters': [],
        'samples': [],
        'rejection': None,
        'uom': ''
    }

    # Get uom from product for rejection display
    if first_sample.product_id.uom_id:
        data['uom'] = first_sample.product_id.uom_id.name

    # Collect parameters and measurements
    param_ids_seen = set()

    # Sort samples by sample_number for correct display order
    # Note: samples here is an Odoo recordset, not a list
    for sample in sorted(samples, key=lambda s: s.sample_number):
        # Check if this is a rejection record
        if sample.qc_reject_reason_id:
            data['rejection'] = {
                'reason_name': sample.qc_reject_reason_id.name,
                'notes': sample.notes or '',
                'qty_rejected': sample.qty_rejected or 0
            }
            continue  # Skip to next sample

        # This is a measurement sample
        measurements = {}

        for line in sample.line_ids:
            point_id = line.check_id.point_id.id

            # Collect all values for this parameter
            values = []
            for value_rec in line.value_ids.sorted('sequence'):
                values.append({
                    'value': value_rec.value,
                    'uom_id': value_rec.uom_id.id if value_rec.uom_id else None,
                    'sequence': value_rec.sequence,
                    'is_within_tolerance': value_rec.is_within_tolerance
                })
            measurements[point_id] = values

            # Add parameter if not seen
            if point_id not in param_ids_seen:
                data['parameters'].append({
                    'id': point_id,
                    'name': line.check_id.point_id.title,
                    'unit': line.check_id.point_id.norm_unit,
                })
                param_ids_seen.add(point_id)

        # Get attachment IDs
        attachment_ids = [att.id for att in sample.image_ids]

        data['samples'].append({
            'sample_number': sample.sample_number,
            'note': sample.notes or '',
            'measurements': measurements,
            'attachment_ids': attachment_ids,
            'qc_status': sample.qc_status or False,
        })

    return data


def mark_samples_as_amended(picking_id, product_id, change_reason=''):
    """
    Mark all active samples for a product as 'amended'.
    This is called BEFORE creating new samples in edit mode.

    Args:
        picking_id (int): Picking ID
        product_id (int): Product ID
        change_reason (str): Reason for amendment

    Returns:
        tuple: (num_amended, next_version)
            - num_amended: Number of samples marked as amended
            - next_version: Version number to use for new samples
    """
    QualityCheckSample = request.env['cus.quality.check.sample']

    # Find all active samples for this product
    active_samples = QualityCheckSample.search([
        ('picking_id', '=', picking_id),
        ('product_id', '=', product_id),
        ('sample_status', '=', 'active')
    ])

    if active_samples:
        # Get current version from active samples
        current_version = active_samples[0].version
        next_version = current_version + 1

        # Mark as amended with reason (keep their current version)
        active_samples.write({
            'sample_status': 'amended',
            'amendment_reason': change_reason
        })

        return (len(active_samples), next_version)

    # No active samples, this is first submission
    return (0, 1)
