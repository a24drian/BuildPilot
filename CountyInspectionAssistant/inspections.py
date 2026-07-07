
INSPECTIONS = [

    # 1. Plumbing Underground + Sewer
    {
        "name": "Plumbing Underground / Sewer Inspection",

        "requirements": [
            "Lot scraped",
            "Box out complete",
            "Underground plumbing installed",
            "Sewer connected"
        ],

        "fail_action": "Call Regina to schedule corrections and re-inspection",

        "pass_action": [
            "Call Francisco to schedule slab prep",
            "Schedule conduit installation",
            "Schedule compaction test"
        ]
    },

    # 2. Slab Inspection
    {
        "name": "Slab Inspection",

        "requirements": [
            "Conduit installed",
            "Compaction completed",
            "Concrete prep finished by company"
        ],

        "fail_action": "Call Francisco back out to correct slab preparation",

        "pass_action": [
            "Schedule concrete pour with Francisco",
            "Order framing materials",
            "Order lumber, trusses, and stairs"
        ]
    },

    # 3. Rough Inspection
    {
        "name": "Rough Inspection",

        "requirements": [
            "Framing complete",
            "Plumbing rough complete",
            "Electrical rough complete",
            "HVAC rough complete",
            "Roof complete"
        ],

        "fail_action": {
            "Plumbing": "Call Regina for plumbing corrections",
            "Electrical": "Call Jeff for electrical corrections",
            "HVAC": "Call Russell for HVAC corrections",
            "Framers": "Call Silvano for framing corrections",
            "Roof": "Call roofing contractor for repairs"
        },

        "pass_action": [
            "Schedule insulation inspection",
            "Schedule duct blast inspection"
        ]
    },

    # 4. Permanent Power
    {
        "name": "Permanent Power Inspection",

        "requirements": [
            "Ground rods visible",
            "Panel covers installed",
            "All exterior boxes caulked"
        ],

        "fail_action": "Re-schedule inspection after corrections",

        "pass_action": [
            "Proceed to Permanent Gas Tag inspection"
        ]
    },

    # 5. Permanent Gas Tag
    {
        "name": "Permanent Gas Tag Inspection",

        "requirements": [
            "Gas appliances connected or properly capped",
            "Gas lines pressure tested and holding"
        ],

        "fail_action": "Re-schedule inspection after corrections",

        "pass_action": [
            "Proceed to Final CO inspection"
        ]
    },

    # 6. Final / CO Inspection
    {
        "name": "Final Inspection / CO",

        "requirements": [
            "Entire house complete",
            "Duct blast certificate complete",
            "Metro inspections complete",
            "All systems operational"
        ],

        "fail_action": "Re-schedule final inspection after corrections",

        "pass_action": [
            "🎉 CONGRATULATIONS — YOU HAVE YOUR CO!"
        ]
    }

]
