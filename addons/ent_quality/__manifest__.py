{
    'name': 'Enterprise Quality',
    'version': '1.0.0',
    'category': 'Quality',
    'summary': 'Community replacement for Enterprise quality_control models',
    'description': """
        Module to provide feature from Enterprise quality_control module to Community,
        So that smsp_quality_v2 can run without Odoo Enterprise
    """,
    'author': 'Wilson',
    'depends': ['stock', 'uom'],
    'data': [
        'security/ir.model.access.csv',
        'views/menu.xml',
        'views/quality_point.xml',
    ],
    'installable': True,
    'application': False,
    'auto_install': False,
    'license': 'LGPL-3',
}
