var Invoice = [];
$("footer").appendTo('#app')
$(":input").keydown(function (e) {
    var key = e.charCode ? e.charCode : e.keyCode ? e.keyCode : 0;
    if (key == 13) {
        e.preventDefault();
        //if (this.id == "btnAddInvoice" || this.id == "btnVolAdd" || this.id == "btnawbcharges") {
        //    return falseViewCheck
        //}
        if (this.id == "btnVolAdd" || this.id == "btnawbcharges" || this.id == "btnManualAdd") {
            return false;
        }

        if (this.id == "chargedetailsAddButton") {
            chargesdetail();
            return false;
        }

        if (this.id == "txtAWBNo") {
            if ($("#txtAWBNo").val() == "") {
                setTimeout(function () {
                    $("#txtAWBNo").focus();
                },10)
                return false;
            }
        }

        if (this.id == "txtCompanyName") {
            if ($("#txtCompanyCode").val() == "") {
                setTimeout(function () {
                    $("#txtCompanyName").focus();
                }, 100);
                return false;
            }
        }
        if (this.id == "custName") {
            if ($("#custCode").val() == "") {
                setTimeout(function () {
                    $("#custName").focus();
                }, 100)
                return false;
            }
        }
        //if (this.id == "CashRecieptNo") {
        //    if ($("#txtpayTerm").val() == "R") {
        //        $("#CashRecieptDate").focus();
        //        return false;
        //    }
        //}

        if (this.id == "txtKeydate2") {
            if ($("#txtKeydate2").val() == "") {
                setTimeout(function () {
                    $("#txtKeydate2").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "shiporigin") {
            if ($("#shiporigincode").val() == "") {
                setTimeout(function () {
                    $("#shiporigin").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "shipname") {
            if ($("#shipname").val() == "") {
                setTimeout(function () {
                    $("#shipname").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "consigdest") {
            if ($("#hdnConsigdestCode").val() == "") {
                setTimeout(function () {
                    $("#consigdest").focus();
                }, 100)
                return false;
            }
        }

        var Allow_Consignee_Name_Blank = false;

        if ($("#ALLOWCONSIGNEENAMEBLANK").is(":checked")) {
            Allow_Consignee_Name_Blank = true;
        }

        if (this.id == "consigname" && !Allow_Consignee_Name_Blank) {
            if ($("#consigname").val() == "") {
                setTimeout(function () {
                    $("#consigname").focus();
                }, 200)
                return false;
            }
        }

        if (this.id == "txtProduct") {
            //if ($("#hdnPcode").val() == "") {
            //    validateForm(["#txtProduct:Product field is required"]);
            //    setTimeout(function () {
            //        $("#txtProduct").focus();
            //    }, 100)
            //    return false;
            //}
            setTimeout(function () {
                if ($("#hdnPcode").val() == "") {
                    validateForm(["#txtProduct:Product field is required"]);
                    $("#txtProduct").focus();
                }
            }, 10);
        }

        if (this.id == "txtVendor") {
            //validateForm(["#txtVendor"]);
            //if ($("#Vendorcode").val() == "") {
            //    setTimeout(function () {
            //        $("#txtVendor").focus();
            //    }, 100)
            //    return false;
            //}
            setTimeout(function () {
                if ($("#Vendorcode").val() == "") {
                    validateForm(["#txtVendor"]);
                    $("#txtVendor").focus();
                }
            }, 10);
        }

        if (this.id == "txtservName") {
            if ($("#txtservName").val() == "") {
                setTimeout(function () {
                    $("#txtservName").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "txtactualWeight") {
            if ($("#txtactualWeight").val() == "") {
                setTimeout(function () {
                    $("#txtactualWeight").focus();
                }, 100)
                return false;
            } else {
                if (!$('#Quantity').is(':disabled')) {
                    setTimeout(function () {
                        $("#Quantity").focus().select();
                    }, 100)
                    return false;
                }
                else if (!$('#txtvolWeight').is(':disabled')) {
                    setTimeout(function () {
                        $("#txtvolWeight").focus();
                    }, 100)
                    return false;
                }
            }
        }

        if (this.id == "txtpayTerm") {
            if ($("#txtpayTerm").val() == "") {
                setTimeout(function () {
                    $("#txtpayTerm").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "txtPieces") {
            if ($("#txtPieces").val() == "") {
                setTimeout(function () {
                    $("#txtPieces").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "txtCharges") {
            if ($("#txtCharges").val() == "") {
                setTimeout(function () {
                    $("#txtCharges").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "txtVendCharges") {
            if ($("#txtVendCharges").val() == "") {
                setTimeout(function () {
                    $("#txtVendCharges").focus();
                }, 100)
                return false;
            }
        }

        if (this.id == "actl_weight") {
            if ($("#actl_weight").val() == "") {
                setTimeout(function () {
                    $("#actl_weight").focus();
                }, 100)
                return false;
            }
        }

        //if (this.id + 1 == "txtCurr") {
        //    inputs.eq(inputs.index(this) + 2).focus().select();
        //    return false;
        //}

        if (this.id == "btnAddInvoice") {
            setTimeout(function () { $("#containerno").focus(); }, 10);

            return false;
        }

        var inputs = $(this)
            .closest("form")
            .find(":input:visible:enabled")
            .not("[readonly]");

        //if (this.id == "txtPieces") {
        //    inputs
        //        .eq(inputs.index(this) + 2)
        //        .focus()
        //        .select();
        //    return false;
        //}

        if (inputs.length - 1 == inputs.index(this)) {
            if (inputs.id == "") {
            } else {
                $(":input:enabled:visible:first")
                    .focus()
                    .select();
            }
        } else {
            if (inputs.eq(inputs.index(this) + 1).attr("id") == "chkcustomerEmail")
                $("#btnAWBDetail_Save").focus();
            //added by pallavi
            else
                inputs
                    .eq(inputs.index(this) + 1)
                    .focus()
                    .select();
        }
    }
});

let CustDetailsObj = {
    cust_code: null,
    cust_Kyc: false,
    shipper_Kyc: false,
    co_courier: false
}

let needToCall = true;
var TargetUrl1 = "/shipEntry/BindShipTable";
function AddSForm() {
    var Centralized_Billing = $("#Centralized_Billing")
        .val()
        .toLowerCase();
    var AccTOAdd = $("#AccTOAdd")
        .val()
        .toLowerCase();
    if (Centralized_Billing == "false") {
        if (AccTOAdd == "false") {
            swal("No Access To Add");
            return false;
        }
        $("#loading").show();

        window.location.href = "/ShipEntry/ShipEntry";
    }
    //document.location = "/ShipEntry/ShipEntry";
}

function EditClick(obj) {
    var AWBNo = obj;
    window.location.href = "/ShipEntry/Edit_shipEntry?AWBNo=" + AWBNo;
}

//var TargetUrl;
function Refresh() {
    GetAjaxWitoutDataPassing(TargetUrl1, BindTable);
}

function DeleteClick(obj) {
    var CCode = obj;
    var DeleteTargetUrl = "/ShipEntry/Delete";
    var Centralized_Billing = $("#Centralized_Billing")
        .val()
        .toLowerCase();
    var AccTODelete = $("#AccTODelete")
        .val()
        .toLowerCase();
    if (Centralized_Billing == "false") {
        if (AccTODelete == "false") {
            swal("No Access To Delete");
            return false;
        }

        swal(
            {
                title: "Do you want to delete this record ?",
                type: "warning",
                showCancelButton: true,
                confirmButtonClass: "btn-danger",
                confirmButtonText: "Yes",
                cancelButtonText: "No",
                closeOnConfirm: false,
                closeOnCancel: true
            },
            function (isConfirm) {
                if (isConfirm) {
                    $.ajax({
                        type: "POST",
                        url: DeleteTargetUrl,
                        contentType: "application/json; charset=utf-8",
                        dataType: "Json",
                        data: JSON.stringify({ AWBNo: CCode }),
                        success: function (data) {
                            // console.log("data", data);
                            swal({ title: data, text: "", type: "success" }, function () {
                                GetAjaxWitoutDataPassing(TargetUrl, BindTable);
                            });
                        },
                        error: function (data) {
                            //console.log(data);
                        }
                    });
                } else {
                    swal("Cancelled", "", "error");
                }
            }
        );
    } else {
        swal("This option is not available. Please contact Administrator");
    }
}
var arr = [];
function checkall(obj) {
    if (arr.length > 0) {
        arr = [];
    }
    var checktable = $("#Ship_tbl").DataTable();
    var rowcollection = checktable.$(".select-checkbox", { page: "all" });

    for (var i = 0; i < rowcollection.length; i++) {
        var cls = rowcollection[i].id;
        if (obj.checked) {
            $("#" + cls).prop("checked", "checked");
            arr.push(rowcollection[i].value);
        } else {
            $("#" + cls).prop("checked", "");
            arr.pop(rowcollection[i].value);
        }
    }
    // console.log(rowcollection)
    // console.log(arr);
}
function rowCheck(obj) {
    var rowValue = obj.value;
    if (!obj.checked) {
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] != null) {
                if (arr[i] == rowValue) {
                    arr.splice(i, 1);
                }
            }
        }
    } else {
        arr.push(rowValue);
    }
    // console.log(arr);
}

function DeleteSDetails() {
    //  console.log(arr);
}
//#endregion

//GetAjaxWitoutDataPassing(TargetUrl1, BindTable); comment by pallavi speed
//#region
//Table binding
function ShipEmail(obj) {
    var email = $(obj).val();
    if ($("#hdnmodeId").val() == "Save") {
        if (email != "") {
            var filter = /^([a-zA-Z0-9_.+-])+\@(([a-zA-Z0-9-])+\.)+([a-zA-Z0-9]{2,4})+$/;
            if (filter.test(email)) {
                return true;
            } else {
                swal("Invalid email id", "", "error");
            }
        }
    }
}

function BindTable(data, type) {
    var branchflag = $("#branchfranchflag").val();
    var shipmenthold = $("#shipmentholdflag").val();
    if (data != null) {
        //console.log(data);
        if (type == "success") {
            $("#refno").hide();
            $("#Printdiv").hide();
            if ($("#ddlformate").val() == "F") {
                $("#tablesection").hide();
                $("#tablesectionformate1").show();

                $("#Ship_tblFormate1").DataTable({
                    data: data,
                    bDestroy: true,
                    columns: [

                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'AWB No');
                            },
                            className: "headcol",
                            render: function (data, type, row, meta) {
                                return (
                                    "<a href='#' onclick='PrintAwb(\"awb\",\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.awbno +
                                    "</a>"
                                );
                            }
                        },
                        {
                            data: "bookdate", 'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Book Date');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "consignee_name", 'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Consignee Name');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "vendor_code", 'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Vendor');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Forwarding No 1');
                            },
                            render: function (data, type, row, meta) {
                                return row.agent_awbno == null || row.agent_awbno == ""
                                    ? ""
                                    : "<a href='#' onclick='PrintAwb(\"label\",\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.agent_awbno +
                                    "-</a><a href='#'  onclick='PrintAwb(\"label1\",\"" +
                                    row.awbno +
                                    "\")' class='text-success' >Label</a>";
                            }
                        }, //forwarding no
                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Forwarding No 2');
                            },
                            render: function (data, type, row, meta) {
                                return row.Agent_AwbNo1 == null || row.Agent_AwbNo1 == ""
                                    ? ""
                                    : "<a href='#' onclick='PrintAwb(\"APIINV\",\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.Agent_AwbNo1 +
                                    "</a>";
                            }
                        },

                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Refernce No');
                            },
                            render: function (data, type, row, meta) {
                                return row.Ref_No == null
                                    ? ""
                                    : "<a href='#'  onclick='PrintAwb(\"rcp\",\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.Ref_No +
                                    "</a>";
                            }
                        },

                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Invoice No');
                            },
                            render: function (data, type, row, meta) {
                                return row.invoice_no == null
                                    ? ""
                                    : "<div  onclick='PerformainvoiceRpt(\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.invoice_no +
                                    "</div>";
                            }
                        },

                        {
                            data: "destination",
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Destination');
                            },
                        },
                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'KYC');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a onclick='OpenKYC(\"" +
                                    row.customer_code +
                                    "\")' class='text-success AwbCode' ><li class='fa fa-pencil'></li></a>&nbsp;<a onclick='OpenKYCAWB(\"" +
                                    row.awbno +
                                    "\")' class='text-success ' ><li class='fa fa-pencil'></li></a>&nbsp;<a onclick='OpenKYCAWBDocument(\"" +
                                    row.awbno +
                                    "\")' class='text-success ' ><li class='fa fa-pencil'></li></a>"
                                );
                            }
                        }, //KYC

                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Mail');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<div onclick='UpdateEmailOnBoooking(\"" +
                                    row.awbno +
                                    "\")' class='text-success AwbCode'><li class='fa fa-envelope'></li></div>"
                                );
                            }
                        }, //Mai
                        {
                            data: null,
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Authority Letter');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a href='#'  onclick='PrintAuthorityLetter(\"" +
                                    row.awbno +
                                    '", "' +
                                    row.vendor_code +
                                    "\")' class='text-success AwbCode'><li class='fa fa-print'></li></a>"
                                );
                            }
                        }, // Authority letter
                        {
                            data: "status",
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Status');
                            },
                        }, //User Id

                        {
                            data: "User_id",
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'User Id');
                            },
                        },
                        {
                            data: null,
                            className: "headcol2",
                            'createdCell': function (td, cellData, rowData, row, col) {
                                $(td).attr('id', 'Action');
                            },
                            render: function (data, type, row) {
                                var edit =
                                    "<a href='/ShipEntry/Edit_shipEntry?AWBNo=" +
                                    row.awbno +
                                    "' target='_blank' data-original-title='Edit' class='btn-transparent btn-xs' data-placement='top' data-toggle='tooltip' title='Edit' id='btnEdit'><i class='fa fa-pencil'></i></a>";
                                if (row.isHold) {
                                    if ($("#AWBNotificationFormatsExists").val() == "true") {
                                        return shipmenthold == "1"
                                            ? edit +
                                            '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="fa fa-play" style="color:yellowgreen;" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>' + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>'
                                            : edit + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>';
                                    }
                                    else {
                                        return shipmenthold == "1"
                                            ? edit +
                                            '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="fa fa-play" style="color:yellowgreen;" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>'
                                            : edit;
                                    }
                                } else {
                                    if ($("#AWBNotificationFormatsExists").val() == "true") {
                                        return shipmenthold == "1"
                                            ? edit +
                                            '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="fa fa-pause" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>' + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>'
                                            : edit + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>';
                                    }
                                    else {
                                        return shipmenthold == "1"
                                            ? edit +
                                            '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="fa fa-pause" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>'
                                            : edit;
                                    }
                                }
                            }
                        },
                    ],
                    dom:
                        "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    // "dom": "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'col-sm-12 padding-0 table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    columnDefs: [
                        { orderable: false, targets: 14 },
                        { searchable: false, targets: [0, 10] },
                        { width: "20%", targets: 4 },
                        { width: "10%", targets: 2 },
                        { width: "5%", targets: 8 }
                    ],
                    pagingType: "full_numbers",
                    select: { style: "multi", selector: "td:first-child" },
                    //"order": [[1, 'desc']],
                    order: [],
                    language: {},
                    buttons: [] //22/06/2021 XN-593
                    //buttons: [
                    //    {
                    //        extend: "excelHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "csvHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "pdfHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "print",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    }
                    //],
                    //initComplete: function () {
                    //    var $buttons = $(".dt-buttons").hide();
                    //    $("li a").on("click", function (e) {
                    //        var btnClass = $(this)
                    //            .parent()
                    //            .attr("id")
                    //            ? ".buttons-" +
                    //            $(this)
                    //                .parent()
                    //                .attr("id")
                    //            : null;
                    //        if (btnClass) $buttons.find(btnClass).click();
                    //    });
                    //}

                });  //end ship-tblformate 1
                $('#Ship_tblFormate1 tfoot th').each(function () {
                    console.log('in');
                    var title = $('#Ship_tblFormate1 tfoot th').eq($(this).index()).text();
                    if (title != "" && title != "Action") {
                        $(this).html('<input type= "text" class="form-control Csearch" placeholder="' + title + '"/>');
                    }
                });

                var ItemTable = $('#Ship_tblFormate1').DataTable();
                ItemTable.columns().every(function () {
                    var Itemcolumn = this;
                    var searchtext = $(this.footer()).find('input');
                    $(this.footer()).find('input').on('keyup keydown', function () {
                        Itemcolumn.search(this.value).draw();
                    });
                    searchtext.on('click', function (e) {
                        e.stopPropagation();
                    })
                });
            } else {
                $("#tablesection").show();
                $("#tablesectionformate1").hide();

                $("#Ship_tbl").DataTable({
                    data: data,
                    bDestroy: true,
                    columns: [
                        {
                            data: "awbno",
                            className: "headcol",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "AWB No");
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a href='/ShipEntry/Edit_shipEntry?AWBNo=" +
                                    row.awbno +
                                    "' class='text-success' target='_blank'>" +
                                    row.awbno +
                                    "</a>"
                                );
                            }
                        },
                        {
                            data: "bookdate",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Book Date");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "shipper_name",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Shipper Name");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "customer_code",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Customer Code");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "customer_name",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Customer Name");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "consignee_name",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Consignee Name");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "destination",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Destination");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "prod_code",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Product");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "vendor_code",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Vendor");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "actl_weight",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Actual Weight");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "chrg_weight",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Charges Weight");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: "pieces",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Pieces");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        }, //for icc
                        {
                            data: "agent_awbno",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Delivery Vendor");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        }, //for icc
                        {
                            data: "agent_awbno",
                            className: "column_hide",
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Agent AWB No");
                            },
                            render: function (data, type, row) {
                                return data === "" ? "&nbsp;" : data;
                            }
                        },
                        {
                            data: null,
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Action");
                            },
                            className: "headcol2",
                            mRender: function (data, type, row, meta) {
                                if (row.isHold) {
                                    if ($("#AWBNotificationFormatsExists").val() == "true") {
                                        return shipmenthold == "0"
                                            ? '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-trash far fa-white"></i></a>' + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>'
                                            : '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-trash far fa-white"></i></a><a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-play" style="color:yellowgreen;" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>'
                                            + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>';
                                    }
                                    else {
                                        return shipmenthold == "0"
                                            ? '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-trash far fa-white"></i></a>'
                                            : '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-trash far fa-white"></i></a><a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno +
                                            '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                            row.awbno +
                                            '\')"><i class="far fa-play" style="color:yellowgreen;" id="holdiconId_' +
                                            row.awbno +
                                            '" value="' +
                                            row.isHold +
                                            '"></i></a>';
                                    }
                                    
                                } else {
                                    if ($("#AWBNotificationFormatsExists").val() == "true") {
                                        return shipmenthold == "0"
                                            ? '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno + '\')"><i class="far fa-trash far fa-white"></i></a>' + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>' : '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno + '\')"><i class="far fa-trash far fa-white"></i></a><a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                            row.awbno + '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' + row.awbno + '\')"><i class="far fa-pause" id="holdiconId_' +
                                            row.awbno + '" value="' + row.isHold + '"></i></a>'
                                            + '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>';

                                    }
                                    else {
                                        return shipmenthold == "0"
                                            ? '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                            row.awbno + '\')"><i class="far fa-trash far fa-white"></i></a>' : '<a href="#" title="Delete" class="btn-transparent btn-xs text-danger" data-placement="top" data-toggle="tooltip" title="Delete" onclick="DeleteClick(\'' +
                                                row.awbno + '\')"><i class="far fa-trash far fa-white"></i></a><a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                                row.awbno + '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' + row.awbno + '\')"><i class="far fa-pause" id="holdiconId_' +
                                                row.awbno + '" value="' + row.isHold + '"></i></a>';

                                    }
                                 }
                            }
                        }
                    ],
                    dom:
                        "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    // "dom": "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'col-sm-12 padding-0 table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    columnDefs: [
                        { orderable: false, targets: [0, 10] },
                        { searchable: false, targets: [0, 10] }
                    ],
                    pagingType: "full_numbers",
                    select: { style: "multi", selector: "td:first-child" },
                    //"order": [[1, 'desc']],
                    order: [],
                    language: {},
                    buttons: [] //22/06/2021 XN-593
                    //buttons: [
                    //    {
                    //        extend: "excelHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "csvHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "pdfHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "print",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    }
                    //],
                    //initComplete: function () {
                    //    var $buttons = $(".dt-buttons").hide();
                    //    $("li a").on("click", function (e) {
                    //        var btnClass = $(this)
                    //            .parent()
                    //            .attr("id")
                    //            ? ".buttons-" +
                    //            $(this)
                    //                .parent()
                    //                .attr("id")
                    //            : null;
                    //        if (btnClass) $buttons.find(btnClass).click();
                    //    });
                    //}
                }); //end ship-tbl
                $('#Ship_tbl tfoot th').each(function () {
                    console.log('in');
                    var title = $('#Ship_tbl tfoot th').eq($(this).index()).text();
                    if (title != "" && title != "Action") {
                        $(this).html('<input type= "text" class="form-control Csearch" placeholder="' + title + '"/>');
                    }
                });

                var ItemTable = $('#Ship_tbl').DataTable();
                ItemTable.columns().every(function () {
                    var Itemcolumn = this;
                    var searchtext = $(this.footer()).find('input');
                    $(this.footer()).find('input').on('keyup keydown', function () {
                        Itemcolumn.search(this.value).draw();
                    });
                    searchtext.on('click', function (e) {
                        e.stopPropagation();
                    })
                });
            } //End else
        }

        if (type == "filter") {
            $("#refno").show();
            $("#Printdiv").show();

            if ($("#ddlformate").val() == "S") {
                $("#tablesection").show();
                $("#tablesectionformate1").hide();
                $("#Ship_tbl").DataTable({
                    data: data,
                    bDestroy: true,
                    columns: [
                        {
                            data: "awbno",
                            className: "headcol",
                            render: function (data, type, row, meta) {
                                return branchflag == "C"
                                    ? row.Awbno
                                    : "<a href='/ShipEntry/Edit_shipEntry?AWBNo=" +
                                    row.Awbno +
                                    "' class='text-success AwbCode' target='_blank'>" +
                                    row.Awbno +
                                    "</a>";
                            }
                        },
                        //{ 'data': 'Awbno', 'className': 'Code' },
                        {
                            data: "BookDate", 'createdCell': function (td) {
                                $(td).attr('id', 'Book Date');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "shipper_name", 'createdCell': function (td) {
                                $(td).attr('id', 'Shipper Name');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "Customer_code", 'createdCell': function (td) {
                                $(td).attr('id', 'Customer Code');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "Customer_Name", 'createdCell': function (td) {
                                $(td).attr('id', 'Customer Name');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "consignee_name", 'createdCell': function (td) {
                                $(td).attr('id', 'Consignee Name');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "destination", 'createdCell': function (td) {
                                $(td).attr('id', 'Destination');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "prod_code", 'createdCell': function (td) {
                                $(td).attr('id', 'Product');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "vendor_code", 'createdCell': function (td) {
                                $(td).attr('id', 'Vendor');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "actl_weight", 'createdCell': function (td) {
                                $(td).attr('id', 'Actual Weight');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "chrg_weight", 'createdCell': function (td) {
                                $(td).attr('id', 'Charge Weight');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "pieces", 'createdCell': function (td) {
                                $(td).attr('id', 'Pieces');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        }, //for icc
                        {
                            data: "Agent_AwbNo", 'createdCell': function (td) {
                                $(td).attr('id', 'Deilvery Vendor');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        }, //for icc
                        {
                            data: "Ref_No", className: "d-none", 'createdCell': function (td) {
                                $(td).attr('id', 'Reference No');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: null,
                            createdCell: function (td, cellData, rowData, row, col) {
                                $(td).attr('id', "Action");
                            },
                            className: "headcol2",
                            mRender: function (data, type, row, meta) {
                                if ($("#AWBNotificationFormatsExists").val() == "true") {
                                    return (
                                        '<a href="#" title="View" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="View" onclick="ViewFilter(\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-eye"></i></a>' +
                                            //"<a href='#' title='Edit' class='btn-transparent btn-xs text-info' data-placement='top' data-toggle='tooltip' title='Edit' onclick='ViewFilter(" + row.Awbno + ")'><i class='far fa-eye'></i></a>"
                                            '<a href="#" title="AWB" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Print AWB" onclick="PrintAwb(\'awb\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Label" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Label" onclick="PrintAwb(\'label\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Performa Invoice" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Performa Invoice" onclick="PrintAwb(\'inv\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Receipt" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Receipt" onclick="PrintAwb(\'rcp\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                             '<a href="#" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Send Mail"  onclick="SendMailToBranch(\'' +
                                            row.awbno + '\')"><i class="far fa-envelope" ></i></a>'
                                    );
                                }
                                else {
                                    return (
                                        '<a href="#" title="View" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="View" onclick="ViewFilter(\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-eye"></i></a>' +
                                            //"<a href='#' title='Edit' class='btn-transparent btn-xs text-info' data-placement='top' data-toggle='tooltip' title='Edit' onclick='ViewFilter(" + row.Awbno + ")'><i class='far fa-eye'></i></a>"
                                            '<a href="#" title="AWB" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Print AWB" onclick="PrintAwb(\'awb\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Label" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Label" onclick="PrintAwb(\'label\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Performa Invoice" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Performa Invoice" onclick="PrintAwb(\'inv\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>' +
                                            '<a href="#" title="Receipt" class="btn-transparent btn-xs text-info" data-placement="top" data-toggle="tooltip" title="Receipt" onclick="PrintAwb(\'rcp\',\'' +
                                            row.Awbno +
                                            '\')"><i class="far fa-print"></i></a>'
                                    );
                                }
                                
                            }
                        }
                    ],
                    dom:
                        "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    columnDefs: [
                        { orderable: false, targets: 10 },
                        { searchable: false, targets: 10 }
                    ],
                    pagingType: "full_numbers",
                    select: { style: "multi", selector: "td:first-child" },
                    order: [],
                    language: {
                        paginate: {
                            next: ">",
                            previous: "<",
                            first: "<<",
                            last: ">>"
                        },
                        aria: {
                            paginate: {
                                next: "Next",
                                previous: "Previous",
                                first: "First",
                                last: "Last"
                            }
                        },
                        sLengthMenu:
                            '<label class="btn btn-sm btn-primary" style="padding: 3.5px 12px !important; border-radius: 0px;color:white ! important;">Items</label>' +
                            "_MENU_" +
                            "</div>"
                    },
                    buttons: [] //22/06/2021 XN-593
                    //buttons: [
                    //    {
                    //        extend: "excelHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "csvHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "pdfHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "print",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    }
                    //],

                    //initComplete: function () {
                    //    var $buttons = $(".dt-buttons").hide();
                    //    $("li a").on("click", function (e) {
                    //        var btnClass = $(this)
                    //            .parent()
                    //            .attr("id")
                    //            ? ".buttons-" +
                    //            $(this)
                    //                .parent()
                    //                .attr("id")
                    //            : null;
                    //        if (btnClass) $buttons.find(btnClass).click();
                    //    });
                    //}
                });
                $("#Ship_tbl").addClass("filterShipTable");
                $("#Ship_tbl_wrapper").addClass("filterShipTableWrapper");
                $('.filterShipTable thead th.headcol2').attr('style', 'width: 92px !important');
                $('#Ship_tblFormate1 tfoot th').each(function () {
                    var title = $('#Ship_tblFormate1 tfoot th').eq($(this).index()).text();
                    if (title != "" && title != "Action") {
                        $(this).html('<input type= "text" class="form-control Csearch" placeholder="' + title + '"/>');
                    }
                });
            } // if ddlformate close
            else {
                // console.log(data);
                $("#tablesection").hide();
                $("#tablesectionformate1").show();
                $("#Ship_tblFormate1").DataTable({
                    data: data,
                    bDestroy: true,
                    columns: [

                        {
                            data: "Awbno", className: "headcol",
                            'createdCell': function (td) {
                                $(td).attr('id', 'AWB No');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a href='#'  onclick='PrintAwb(\"awb\",\"" +
                                    row.Awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.Awbno +
                                    "</a>"
                                );
                            }
                        },
                        {
                            data: "BookDate", 'createdCell': function (td) {
                                $(td).attr('id', 'Book Date');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "consignee_name", 'createdCell': function (td) {
                                $(td).attr('id', 'Consignee Name');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "vendor_code", 'createdCell': function (td) {
                                $(td).attr('id', 'vendor');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: "Agent_AwbNo",
                            'createdCell': function (td) {
                                $(td).attr('id', 'Forwarding No 1');
                            },
                            render: function (data, type, row, meta) {
                                return row.Agent_AwbNo == null || row.Agent_AwbNo == ""
                                    ? ""
                                    : "<a href='#'  onclick='PrintAwb(\"label\",\"" +
                                    row.Awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.Agent_AwbNo +
                                    "&nbsp;</a><a href='#'  onclick='PrintAwb(\"label1\",\"" +
                                    row.Awbno +
                                    "\")' class='text-success' >Label</a>";
                            }
                        }, //forwarding no
                        {
                            data: "Agent_AwbNo1", 'createdCell': function (td) {
                                $(td).attr('id', 'Agent Awb No');
                            },
                            'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },

                        {
                            data: "Ref_No",
                            'createdCell': function (td) {
                                $(td).attr('id', 'Ref No');
                            },
                            render: function (data, type, row, meta) {
                                return row.Ref_No == null
                                    ? ""
                                    : "<a href='#'  onclick='PrintAwb(\"rcp\",\"" +
                                    row.Awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.Ref_No +
                                    "</a>";
                            }
                        },

                        {
                            data: "invoice_no",
                            'createdCell': function (td) {
                                $(td).attr('id', 'Invoice No');
                            },
                            render: function (data, type, row, meta) {
                                return row.invoice_no == null
                                    ? ""
                                    : "<div   onclick='PerformainvoiceRpt(\"" +
                                    row.Awbno +
                                    "\")' class='text-success AwbCode' >" +
                                    row.invoice_no +
                                    "</div>";
                            }
                        },

                        {
                            data: "destination", 'createdCell': function (td) {
                                $(td).attr('id', 'Destination');
                            }, 'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        },
                        {
                            data: null,
                            'createdCell': function (td) {
                                $(td).attr('id', 'KYC');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a onclick='OpenKYC(\"" +
                                    row.Customer_code +
                                    "\")' class='text-success AwbCode' ><li class='fa fa-pencil'></li></a>&nbsp;<a onclick='OpenKYCAWB(\"" +
                                    row.Awbno +
                                    "\")' class='text-success ' ><li class='fa fa-pencil'></li></a>&nbsp;<a onclick='OpenKYCAWBDocument(\"" +
                                    row.awbno +
                                    "\")' class='text-success ' ><li class='fa fa-pencil'></li></a>"
                                );
                            }
                        }, //KYC

                        {
                            data: null,
                            'createdCell': function (td) {
                                $(td).attr('id', 'Mail');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<div onclick='UpdateEmailOnBoooking(\"" +
                                    row.Awbno +
                                    "\")' class='text-success AwbCode' ><li class='fa fa-envelope'></li></div>"
                                );
                            }
                        }, //Mai
                        {
                            data: null,
                            'createdCell': function (td) {
                                $(td).attr('id', 'Authority Letter');
                            },
                            render: function (data, type, row, meta) {
                                return (
                                    "<a href='#'  onclick='PrintAuthorityLetter(\"" +
                                    row.Awbno +
                                    '", "' +
                                    row.vendor_code +
                                    "\")' class='text-success AwbCode' ><li class='fa fa-print'></li></a>"
                                );
                            }
                        }, // Authority letter
                        {
                            data: "status", 'createdCell': function (td) {
                                $(td).attr('id', 'Status');
                            }, 'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        }, //Status
                        {
                            data: "User_id", 'createdCell': function (td) {
                                $(td).attr('id', 'User Id');
                            }, 'render': function (data, type, row) {
                                return data === '' ? '&nbsp;' : data
                            }
                        }, //User Id
                        {
                            data: null, className: "Code headcol2", 'createdCell': function (td) {
                                $(td).attr('id', 'Action');
                            },
                            render: function (data, type, row) {
                                var edit =
                                    "<a href='/ShipEntry/Edit_shipEntry?AWBNo=" +
                                    row.Awbno +
                                    "' target='_blank' data-original-title='Edit' class='btn-transparent btn-xs' data-placement='top' data-toggle='tooltip' title='Edit' id='btnEdit'  ><i class='far fa-pencil'></i></a>";
                                if (row.isHold) {
                                    return shipmenthold == "1"
                                        ? edit +
                                        '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                        row.Awbno +
                                        '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                        row.Awbno +
                                        '\')"><i class="far fa-play" style="color:yellowgreen;" id="holdiconId_' +
                                        row.Awbno +
                                        '" value="' +
                                        row.isHold +
                                        '"></i></a>'
                                        : edit;
                                } else {
                                    return shipmenthold == "1"
                                        ? edit +
                                        '<a href="#" title="HoldUnhold" style="display:none;" id="holdunhold' +
                                        row.Awbno +
                                        '" class="btn-transparent btn-xs" data-placement="top" data-toggle="tooltip" title="Hold" onclick="HoldUnhold(\'' +
                                        row.Awbno +
                                        '\')"><i class="far fa-pause" id="holdiconId_' +
                                        row.Awbno +
                                        '" value="' +
                                        row.isHold +
                                        '"></i></a>'
                                        : edit;

                                }
                            }
                        },
                    ],
                    dom:
                        "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                    columnDefs: [
                        { orderable: false, targets: 10 },
                        { searchable: false, targets: 10 },
                        { width: "20%", targets: 4 },
                        { width: "10%", targets: 2 },
                        { width: "5%", targets: 8 }
                    ],

                    pagingType: "full_numbers",
                    select: { style: "multi", selector: "td:first-child" },
                    order: [],
                    //"order": [[1, 'desc']],
                    language: {
                        paginate: {
                            next: ">",
                            previous: "<",
                            first: "<<",
                            last: ">>"
                        },
                        aria: {
                            paginate: {
                                next: "Next",
                                previous: "Previous",
                                first: "First",
                                last: "Last"
                            }
                        },
                        sLengthMenu:
                            '<label class="btn btn-sm btn-primary" style="padding: 3.5px 12px !important; border-radius: 0px;color:white ! important;">Items</label>' +
                            "_MENU_" +
                            "</div>"
                    },
                    buttons: [] //22/06/2021 XN-593
                    //buttons: [
                    //    {
                    //        extend: "excelHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "csvHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "pdfHtml5",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    },
                    //    {
                    //        extend: "print",
                    //        exportOptions: {
                    //            columns: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
                    //        }
                    //    }
                    //],
                    //initComplete: function () {
                    //    var $buttons = $(".dt-buttons").hide();
                    //    $("li a").on("click", function (e) {
                    //        var btnClass = $(this)
                    //            .parent()
                    //            .attr("id")
                    //            ? ".buttons-" +
                    //            $(this)
                    //                .parent()
                    //                .attr("id")
                    //            : null;
                    //        if (btnClass) $buttons.find(btnClass).click();
                    //    });
                    //}
                });

                $('#Ship_tblFormate1 tfoot th').each(function () {
                    var title = $('#Ship_tblFormate1 tfoot th').eq($(this).index()).text();
                    if (title != "" && title != "Action") {
                        $(this).html('<input type= "text" class="form-control Csearch" placeholder="' + title + '"/>');
                    }
                });
                if ($("#EMAILONBOOKING").val() == "false") {
                    $("#Ship_tblFormate1")
                        .DataTable()
                        .column(9)
                        .visible(false);
                }
            }
        }
    }
}

function OpenKYCAWB(awbno) {

    var radioType = "";
    var SearchType = "A";

    if (awbno != "") {
        $("#kycModal").modal({ backdrop: "static", keyboard: false });
        $("#btnkyc").show();
        BindKyc(awbno, radioType, SearchType);
        $(".deletekycdetail").hide();
    } else {
        toastr.options.positionClass = "toast-bottom-center";
        toastr.error("Please Enter AwbNo");
    }
}

function OpenKYCAWBDocument(awbno) {
    if (awbno != "") {
        var url = "/ShipEntry/DownloadDocumentKyc?awbno=" + awbno;
        $.ajax({
            url: url, success: function (result) {
                window.location.href = url
            }, error: function (jqXHR, textStatus, errorThrown) {
                toastr.error('File Not Found');
            }
        });
    } else {
        toastr.options.positionClass = "toast-bottom-center";
        toastr.error("Please Enter AwbNo"); 
    }
}


function OpenKYC(CustCode) {
    var name = CustCode;
    var awbno = "";     //190201
    if (name != "") {
        $.ajax({
            type: "POST",
            url: "/ShipEntry/CheckCustomerKYC",
            contentType: "application/json; charset=utf-8",
            dataType: "Json",
            data: JSON.stringify({ name: name, awbno: awbno}),
            success: function (data) {
                if (data.error != "") {
                    swal(data.error);
                    return false;
                } else {
                    if (data.filename != "") {
                        //var url = "/ShipEntry/DownloadCustomerKYC?imagetype=" + data.imagetype + "&filename=" + data.filename;
                        //window.location.href = url;
                        window.open(
                            "/ShipEntry/DownloadCustomerKYC?imagetype=" +
                            data.imagetype +
                            "&filename=" +
                            data.filename,
                            "_blank"
                        );
                    } else swal("Image not exist");
                }
            }
        });
    } else {
        toastr.options.positionClass = "toast-bottom-center";
        toastr.error("Please Enter AwbNo");
        //swal("",'','error');
    }
}

function UpdateEmailOnBoooking(awbno) {
    $.ajax({
        type: "POST",
        url: "/ShipEntry/UpdateEmailOnBooking",
        contentType: "application/json; charset=utf-8",
        dataType: "Json",
        data: JSON.stringify({ awbno: awbno }),
        success: function (data) {
            if (data.error != "") {
                swal(data.error);
                return false;
            } else {
                swal("Successfully update");
            }
        }
    });
}

function PerformainvoiceRpt(awbno) {
    $("#rptPerformainvoiceawbno").val(awbno);
    $("#pnlPerformainvoice").modal();
}
function DownloadPerformaInvoiceRpt() {

    var type = document.querySelector('input[name="rdTypePerforma"]:checked')
        .value;
    var awbno = $("#rptPerformainvoiceawbno").val();
    $("#pnlPerformainvoice").modal("hide");
    if (type == "N") {
        PrintAwb("inv", awbno.trim());
    } else {
        PrintAwb("invoice", awbno.trim());
    }
}

function HoldUnhold(obj) {
    var ChildId = obj;
    $("#hdnchildId").val(ChildId);
    $("#txtholdUnhold").val("");
    var AWBNo = obj;
    document.getElementById("hdnholdunhold").value = AWBNo;
    //XL-655
    $.ajax({
        type: "GET",
        url: "/ShipEntry/CheckStatus",
        contentType: "application/json; charset=utf-8",
        dataType: "Json",
        data: { AWBNO: AWBNo },
        success: function (data) {
            if (data) {
                $("#txtholdUnhold").attr(
                    "placeholder",
                    "Enter the Reason for Release the Shipment"
                );
                $("#lblreason").text("Release Reason ");
                HoldDetails(AWBNo);
                $("#tbl_holddtls").show();
                $("#btnhold").modal({ backdrop: "static", keyboard: false });
            } else {
                $("#txtholdUnhold").attr(
                    "placeholder",
                    "Enter the Reason for Hold the Shipment"
                );
                $("#lblreason").text("Hold Reason ");
                $("#tbl_holddtls").hide();
                $("#btnhold").modal({ backdrop: "static", keyboard: false });
            }
        }
    });
    //XL-655
}
//XL-673
function HoldDetails(obj) {
    var AWBNo = obj;
    $.ajax({
        type: "GET",
        url: "/ShipEntry/HoldDetails",
        contentType: "application/json; charset=utf-8",
        dataType: "Json",
        data: { AWBNO: AWBNo },
        success: function (data) {
            if (data != null) {
                $("#tbl_holddtls").DataTable({
                    data: data,
                    searching: false,
                    paging: false,
                    info: false,
                    lengthChange: false,
                    bDestroy: true,
                    columns: [
                        { data: "Hold_Status" },
                        { data: "Hold_Date" },
                        { data: "Hold_Time" },
                        { data: "Hold_User" },
                        { data: "Hold_Remark" }
                    ]
                });
            }
        }
    });
}
//XL-673

function ViewFilter(obj) {
    var AWBNo = obj;
    if ($("#ViewCheck").val() == "CustomerShipEntry") {
        var type = "CustomerShipEntry";
        window.open(
            "/ShipEntry/Edit_shipEntry?AWBNo=" + AWBNo + "&Type=" + type,
            "target_blank"
        );
    } else {
        window.open("/ShipEntry/Edit_shipEntry?AWBNo=" + AWBNo, "target_blank");
    }
}

function SaveHoldUnhold() {
    var isholdunhold = 0;
    var awbno = $("#hdnholdunhold").val();
    var Reason = $("#txtholdUnhold").val();
    var childId = $("#hdnchildId").val();
    var Status = $("#txtholdUnhold").attr("placeholder");
    if (Status == "Enter the Reason for Hold the Shipment") {
        isholdunhold = 1;
    } else {
        isholdunhold = 0;
    }
    var validate = validateForm(["#txtholdUnhold:please enter reason"]);
    if (validate) {
        $.ajax({
            type: "POST",
            url: "/ShipEntry/HoldUnhold",
            contentType: "application/json; charset=utf-8",
            dataType: "Json",
            data: JSON.stringify({
                AWBNo: awbno,
                reason: Reason,
                isholdunhold: isholdunhold
            }),
            success: function (data) {
                $("#btnhold").modal("hide");
                swal("Saved Successfully!!!!", "", "success");
                GetAjaxWitoutDataPassing(TargetUrl1, BindTable);
            }
        });
    }
}

function SearchAWB(obj) {
    
    if (obj == 13) {
        var type = "";
        if ($('#ViewCheck').val() != "") {
            type = $("#ViewCheck").val().trim();
        }
        else {
            type = $("#chkSearchType").val().trim();
        }
        var url = window.location.pathname.split("/");
        var action = url[2];

        var awbno = $("#txtSearch").val().trim();
        if (awbno == "") {
            toastr.error("Please enter AWB No. for search");
            return false;
        }

        if (awbno != "") {
            if ($('#ddlformate').val() == 'F' && action == 'ShipEntryList') {
                $.ajax({
                    type: "GET",
                    url: "/ShipEntry/CheckAwbExistance2",
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: { AWBNO: awbno, type: type },
                    success: function (data) {
                        if (data[0].ErrorMsg == "") //XN-997
                            BindTable(data, "success");
                        else
                            toastr.error(data[0].ErrorMsg);
                    }
                });
                // GetAjaxWitoutDataPassing("/shipEntry/CheckAwbExistance2", BindTable);
            }
            else {
                $.ajax({
                    type: "GET",
                    url: "/ShipEntry/CheckAwbExistance",
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: { AWBNO: awbno, type: type },
                    success: function (data) {
                        if (data != "") {
                            toastr.error(data); //XN-997
                            //window.location.href = "/ShipEntry/ShipEntry";
                            return false;
                        }
                        else {
                            window.location.href = "/ShipEntry/Edit_shipEntry?AWBNo=" + awbno + "&Type=" + type;
                        }
                    }
                });
            }

        }

    }
}

function SearchAWBData(obj,ntype) {

    if (obj == 13) {
        var type = "";
        var type2 = "";
        if ($('#ViewCheck').val() != "") {
            type = $("#ViewCheck").val().trim();
        }
        else {
            type = $("#chkSearchType").val().trim();
        }
        var url = window.location.pathname.split("/");
        var action = url[2];

        var awbno = ntype == "C" ? $("#txtcustawbno").text().trim() : $("#lblShowAwb").text().trim();
        type2 = type;
        type2 = ntype == "C" ? "" : type;

        if (awbno == "") {
            toastr.error("Please enter AWB No. for search");
            return false;
        }

        if (awbno != "") {
            if ($('#ddlformate').val() == 'F' && action == 'ShipEntryList') {
                $.ajax({
                    type: "GET",
                    url: "/ShipEntry/CheckAwbExistance2",
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: { AWBNO: awbno, type: type2 },
                    success: function (data) {
                        if (data[0].ErrorMsg == "") //XN-997
                            BindTable(data, "success");
                        else
                            toastr.error(data[0].ErrorMsg);
                    }
                });
                // GetAjaxWitoutDataPassing("/shipEntry/CheckAwbExistance2", BindTable);
            }
            else {
                $.ajax({
                    type: "GET",
                    url: "/ShipEntry/CheckAwbExistance",
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: { AWBNO: awbno, type: type2 },
                    success: function (data) {
                        if (data != "") {
                            toastr.error(data); //XN-997
                            //window.location.href = "/ShipEntry/ShipEntry";
                            return false;
                        }
                        else {
                            window.location.href = "/ShipEntry/Edit_shipEntry?AWBNo=" + awbno + "&Type=" + type;
                        }
                    }
                });
            }

        }

    }
}

//comment by pallavi
//$(document).ready(function () {
//
//    BindTable();
//    if ($("#holdiconId").val("true")) {
//        $("#holdiconId").addClass('fa fa-play');
//    }
//    else {
//        $("#holdiconId").addClass('fa fa-pause');
//    }
//});

function GetAjaxWitoutDataPassing(targetUrl, funName) {
    $.ajax({
        url: targetUrl,
        method: "GET",
        dataType: "json",
        success: function (data) {
            var success = "success";
            funName(data, success);
        },
        error: function (data) {
            var error = "error";
            funName(data, error);
        }
    });
}

var contextkey = $("#CompContext").val();
$("#txtCompanyName").on("keydown", function (e) {
    // AutoComplete("txtCompanyName", "14", "CompContext", "txtCompanyCode", e.keyCode, "getcomp");
    AutoComplete(
        "txtCompanyName",
        "14",
        "CompanyContextKey",
        "txtCompanyCode",
        e.keyCode,
        "getcomp"
    );
});

function getcomp() {
    var CompanyVal = $("#txtCompanyCode").val();
    var CompanyText = $("#txtCompanyName").val();
    var CustcodeKey = $("#CustCode_Contextkeys").val();
    var CustNamekey = $("#CustName_Contextkey").val();
    var textval = "";
    if (CompanyVal != null && CompanyVal != "") {
        var arr = [];
        arr = CustNamekey.split(",");
        if (arr.length > 4) {
            arr.splice(3, 3);
            textval = arr.toString();
        }
        if (CustcodeKey != null) {
            $("#CustCode_Contextkeys").val(CustcodeKey + "," + CompanyText);
        }
        if (CustNamekey != null) {
            if (textval != "") {
                $("#CustName_Contextkey").val(textval + "," + "," + CompanyVal);
            } else {
                $("#CustName_Contextkey").val(CustNamekey + "," + CompanyVal);
            }
        }
    } else {
        code = $("#txtCompanyCode").val();
        $.ajax({
            url: "/Service3/getCompValidate",
            type: "POST",
            data: JSON.stringify({ compcode: code }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.compcode != null && data.compcode != "") {
                    $("#txtCompanyName").val(data.compname);
                    $("#txtCompanyCode").val(data.compcode);
                    if (CustcodeKey != null) {
                        $("#CustCode_Contextkeys").val(CustcodeKey + "," + data.compcode);
                    }
                    if (CustNamekey != null) {
                        $("#CustName_Contextkey").val(CustNamekey + "," + data.compcode);
                    }
                }
            }
        });
    }
}

//XL-631
$("#txtProduct2").autocomplete({
    source: function (request, response) {
        $.ajax({
            url: "/AutoComplete/GetProduct",
            type: "GET",
            data: { prefix: request.term, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                response(
                    $.map(data, function (item) {
                        return { value: item };
                    })
                );
            }
        });
        return false;
    },
    minLength: 1,
    autoFocus: true,
    select: function (event, ui) {
        $("#txtProduct2").val(ui.item.value);
    }
});

$("#txtProduct2").on("autocompleteclose", function (event, ui) {
    var Prod2val = $("#txtProduct2").val();
    var Prod2code = $("#txtProduct2Code").val();
    if (Prod2val != null && Prod2val != "") {
        var arr = [];
        arr = Prod2val.split("|");

        if (arr.length == 1) {
            $("#txtProduct2").val("");
            $("#txtProduct2Code").val("");
            swal("No matching record found !!", "", "error");
        } else {
            if (arr.length > 1) {
                $("#txtProduct2").val(arr[0].trim());
                $("#txtProduct2Code").val(arr[1].trim());
                getChargesDetail();
            } else {
                if ($("#txtProduct2").val() == "") {
                    $("#txtProduct2Code").val("");
                    $("#txtProduct2").focus();
                    swal("Enter Delivery Product ! ", "", "error");
                    return false;
                }
                if ($("#txtProduct2Code").val() == "") {
                    $("#txtProduct2").val("");
                    $("#txtProduct2").focus();
                    swal("Delivery Product  is Invalid !!", "", "error");
                    return false;
                }
            }
        }
    } else {
        $("#txtProduct2").val("");
        $("#txtProduct2Code").val("");
        swal("Enter Delivery Product  Details!!", "", "error");
    }
});
//XL-631

$("#txtservName").autocomplete({
    source: function (request, response) {
        var url = window.location.pathname.split("/");
        var action = url[2];
        if (action != "CustomerShipEntry") {
            $.ajax({
                url: "/AutoComplete/GetAirlinesServices",
                type: "GET",
                data: {
                    prefix: request.term,
                    ContextKey: $("#Service_ContextKey").val()
                },
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                success: function (data) {
                    response(
                        $.map(data, function (item) {
                            return { value: item };
                        })
                    );
                }
            });
            return false;
        }
    },
    minLength: 1,
    autoFocus: true,
    select: function (event, ui) {
        if (action != "CustomerShipEntry") {
            if ($("#VENDOR_SERVICE").val() == "TRUE")
                $("#VendorserviceContextKey").val(
                    $("#VendContextkey").val() + "," + $("#txtservName").val()
                );
        }
    }
});

$("#txtservName").on("autocompleteclose", function (event, ui) {
    //var url = window.location.pathname.split("/");
    //var action = url[2];
    
    //if (action != "CustomerShipEntry") {
    //    //XL-631
        
    //    if (
    //        $("#txtservName2").val() == "" || (ChangeVendorCode1 == $("#txtVendor2Code").val() && ChangeServName1 == $("#txtservName2").val())
    //    ) {
    //        $("#txtservName2").val($("#txtservName").val());
    //        // getChargesDetail();
    //    }
    //    //XL-631
    //    $("#hdnservice").val($("#txtservName2").val());

    //    getvendoronservice();
    //} else {
    //    getvendoronservicecust();
    //}
    //ChangeServName1 = $("#txtservName").val();
    //ChangeServName2 = $("#txtservName").val();
    //if ($(this).val() != "")
    //    getChargesDetail();
});

//186201 -- calling on blur
$("#txtservName").blur(function () {
    
    var url = window.location.pathname.split("/");
    var action = url[2];

    if (action != "CustomerShipEntry") {
        //XL-631

        if (
            $("#txtservName2").val() == "" || (ChangeVendorCode1 == $("#txtVendor2Code").val() && ChangeServName1 == $("#txtservName2").val())
        ) {
            $("#txtservName2").val($("#txtservName").val());
            // getChargesDetail();
        }
        //XL-631
        $("#hdnservice").val($("#txtservName2").val());
        if ($("#hdnmodeId").val().toLowerCase().trim() != "update") {
            getvendoronservice();
        }
    } else {
        getvendoronservicecust();
    }
    ChangeServName1 = $("#txtservName").val();
    ChangeServName2 = $("#txtservName").val();

    setTimeout(function () {
        UPSAddressValidation();
    }, 300);

    if (enterPressed && $(this).val() != "" && $("#ADDITIONAL_CUSTOMER_FLAG").val() == "true") {
        getChargesDetail();

        GetVolumeDiscount();
        Getweights();
    }
    else if ($(this).val() != "" && $("#ADDITIONAL_CUSTOMER_FLAG").val() == "false") {
        getChargesDetail();
        GetVolumeDiscount();
        Getweights();

    } 
    enterPressed = false;

});


$("#txtProduct").blur(function () {

    var url = window.location.pathname.split("/");
    var action = url[2];

    if (action != "CustomerShipEntry") {
        if ($("#hdnmodeId").val().toLowerCase().trim() != "update") {
            getChargesDetail();
            getvendoronservice();
        }
    } else {
        getChargesDetail();
        getvendoronservicecust();
    }

});


let enterPressed = false;

$("#txtservName").keydown(function (event) {
    // Check if the Enter key was pressed
    if (event.key === "Enter") {
        enterPressed = true;
    }
    else {
        enterPressed = false;
    }
});

//XL-631
$("#txtservName2").autocomplete({
    source: function (request, response) {
        var url = window.location.pathname.split("/");
        var action = url[2];
        if (action != "CustomerShipEntry") {
            $.ajax({
                url: "/AutoComplete/GetAirlinesServices",
                type: "GET",
                data: {
                    prefix: request.term,
                    ContextKey: $("#Service_ContextKey").val()
                },
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                success: function (data) {
                    response(
                        $.map(data, function (item) {
                            return { value: item };
                        })
                    );
                }
            });
            return false;
        }
    },
    minLength: 1,
    autoFocus: true,
    select: function (event, ui) {
        $("#txtservName2").val(ui.item.value);
    }
});

$("#txtservName2").on("autocompleteclose", function (event, ui) {
    var ServName = $("#txtservName2").val();
    if (ServName == "No matching found..!") {
        $("#txtservName2").val("");
    } else {
        ChangeServName2 = $("#txtservName2").val();
        getvendoronservice2();
    }
    // getChargesDetail();
});

//XL-631

//XL-627
function GetFixedValues() {
    if ($("#hdnmodeId").val() == "Save") {
        //FIXPRODUCT
        FixProduct();
        //FIXPRODUCT

        //FIXVENDOR
        if (($("#txtservName").val() == "" || $("#txtservName").val() == null) || $("#VENDOR_SERVICE").val() == 'FALSE') {
            if (typeof (FixVendor) == "function")
                FixVendor();
        }
        //FIXVENDOR

        //Default_Service
        if (typeof (Default_Service) == "function")
            Default_Service();
        //Default_Service
    }
}
//XL-627

function getvendoronservice() {
    var ServiceVal = $("#txtservName").val();
    var VendCodeVal = $("#Vendorcode").val();

    if (
        ServiceVal != null &&
        ServiceVal != "" &&
        $("#VENDOR_SERVICE").val() == "TRUE"
    ) {
        $.ajax({
            url: "/Service3/getvendoronservice",
            type: "POST",
            // data: JSON.stringify({ mvend: VendCodeVal, mservice: ServiceVal }),
            data: JSON.stringify({ mservice: ServiceVal + "," + $('#custCode').val() + "," + $('#hdnConsigdestCode').val() }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                $("#VendorserviceContextKey").val(
                    $("#VendContextkey").val() + "," + $("#txtservName").val()
                );
                //if (data.vend2 != "" && data.vend2 != null) {
                //    $('#txtVendor2Code').val(data.vend2);
                //    $('#txtVendor2').val(data.name);
                //}
                //XL-631
                if (
                    $("#txtVendor2").val() == "" ||
                    $("#txtVendor2Code").val() == "" ||
                    $("#txtVendor2Code").val() == $("#Vendorcode").val()
                ) {
                    $("#txtVendor2").val(data.name);
                    $("#txtVendor2Code").val(data.vend2);
                }
                //XL-631
                
                    $("#Vendorcode").val(data.vend2);
                    $("#txtVendor").val(data.name);
                   
                
                validateForm(['#txtVendor']);
                S_H_SpecialServicesAccrd(); //XL-718
                Getweights();
                //GetVolumeDiscount()
            }
        });
    }
    else if ($("#VENDOR_SERVICE").val() == "FALSE") {
        //Getweights();
        //GetVolumeDiscount()
        S_H_SpecialServicesAccrd(); //XL-718
    }
}

function getvendoronservice2() {
    var ServiceVal = $("#txtservName2").val();
    var VendCodeVal = $("#txtVendor2Code").val();

    if (
        ServiceVal != null &&
        ServiceVal != "" &&
        $("#VENDOR_SERVICE").val() == "TRUE"
    ) {
        $.ajax({
            url: "/Service3/getvendoronservice",
            type: "POST",
            // data: JSON.stringify({ mvend: VendCodeVal, mservice: ServiceVal }),
            data: JSON.stringify({ mservice: ServiceVal }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                $("#VendorserviceContextKey").val(
                    $("#VendContextkey").val() + "," + $("#txtservName").val()
                );
                
                    $("#txtVendor2Code").val(data.vend2);
                    $("#txtVendor2").val(data.name);
                    Getweights();
                
                validateForm(['#txtVendor']);
                S_H_SpecialServicesAccrd(); //XL-718
            }
        });
    }
}

function getvendoronservicecust() {
    var ServiceVal = $("#txtservName").val();
    var VendCodeVal = $("#Vendorcode").val();
    var SerContKey =
        $("#ContractContextKey")
            .val()
            .trim() +
        "," +
        $("#txtservName").val() + "," + $('#hdnConsigdestCode').val() ;

    if (
        ServiceVal != null &&
        ServiceVal != "" &&
        $("#VENDOR_SERVICE").val() == "TRUE"
    ) {
        $.ajax({
            url: "/Service3/getvendoronservicecust",
            type: "POST",
            // data: JSON.stringify({ mvend: VendCodeVal, mservice: ServiceVal }),
            data: JSON.stringify({ ContextKey: SerContKey }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                
                    $("#Vendorcode").val(data.vend2);
                    $("#txtVendor").val(data.name);
                    Getweights();
                
                validateForm(['#txtVendor']);
                S_H_SpecialServicesAccrd(); //XL-718
                //Getweights();
                //  GetVolumeDiscount()
            }
        });
    }
    else if ($("#VENDOR_SERVICE").val() == "FALSE") {
        S_H_SpecialServicesAccrd(); //XL-718
        //Getweights();
        //GetVolumeDiscount()
    }
}

$("#txtAirline").autocomplete({
    source: function (request, response) {
        $.ajax({
            url: "/AutoComplete/GetAirlines",
            type: "GET",
            data: { prefix: request.term, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                response(
                    $.map(data, function (item) {
                        return { value: item };
                    })
                );
            }
        });
        return false;
    },
    minLength: 1,
    autoFocus: true,
    //focus: function (event, ui) {
    //    this.value = ui.item.value;
    select: function (event, ui) {
        $("#txtAirline").val(ui.item.value);
    },
    close: function (event, ui) {
        //AutoDestClose(event.keyCode);
        var inputs = $(this)
            .closest("form")
            .find(":input:visible:enabled")
            .not("[readonly]");
        if (event.keyCode == 13) {
            inputs
                .eq(inputs.index(this) + 1)
                .focus()
                .select();
        }
    }
});

$("#txtAirline").on("autocompleteclose", function (event, ui) {
    var custcourier = $("#cocourier").val();
    var vendcode = $("#Vendorcode").val();
    var airline = $("#txtAirline").val();
    if (airline != "" && vendcode.toUpperCase() == "SK1") {
        $.ajax({
            url: "/Service3/getairproduct",
            type: "POST",
            data: JSON.stringify({ airline: airline }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.prod != "" && data.prod != null) {
                    $("#hdnPcode").val(data.prod);
                    var mProd = data.pname + " | " + data.prod + " | " + data.ptype;
                    $("#txtProduct").val(mProd);
                    checkProd();
                }
            }
        });
    }
});

$('#txtPONumber').on("keydown", function (e) {
    AutoComplete('txtPONumber', '22', 'POContextKey', 'txtPONumberCode', e.keyCode);
});

$("#txtContent").autocomplete({
    minLength: 1,
    source: function (request, response) {
        var term = request.term;

        // substring of new string (only when a comma is in string)
        if (term.indexOf(", ") > 0) {
            var index = term.lastIndexOf(", ");
            term = term.substring(index + 2);
        }
        $.ajax({
            url: "/AutoComplete/GetContent",
            type: "GET",
            data: { prefix: term, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                response(
                    $.map(data, function (item) {
                        return { value: item.split("|")[0] };
                    })
                );
            }
        });
    },
    focus: function () {
        return false;
    },
    select: function (event, ui) {
        var terms = split(this.value);
        terms.pop();
        terms.push(ui.item.value);
        terms.push("");
        this.value = terms.join(", ");
        return false;
    }
});

function split(val) {
    return val.split(/,\s*/);
}

function extractLast(term) {
    return split(term).pop();
}

$("#txtInstruction").autocomplete({
    source: function (request, response) {
        $.ajax({
            url: "/AutoComplete/GetInstruction",
            type: "GET",
            data: { prefix: request.term, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                response(
                    $.map(data, function (item) {
                        return { value: item };
                    })
                );
            }
        });
        return false;
    },
    minLength: 1,
    autoFocus: true,
    focus: function () {
        return false;
    },
    select: function (event, ui) {
        var terms = split(this.value);
        terms.pop();
        terms.push(ui.item.value);
        terms.push("");
        this.value = terms.join(", ");
        return false;
    }
});

function getProd() {
    
    var code = $("#hdnPcode").val();
    var prodname = $("#txtProduct").val();
    if (prodname != "" && code != "") {
        $.ajax({
            url: "/Service3/getProduct",
            type: "POST",
            data: JSON.stringify({ code: code }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.code != null && data.code != "") {
                    $("#txtProduct").val(data.name);
                    $("#hdnPcode").val(data.code);
                    $("#hdnPType").val(data.prodtype);
                    $("#hdndoctype").val(data.type);
                    $("#hdnreqcontent").val(data.reqcontent);
                    $("#hdnreqshipval").val(data.reqshipval);
                    if ($("#txtContent").val() == "") $("txtContent").val(data.content);
                    if ($("#hdndoctype").val() == "D") $("#ddlDN").val("DOX");
                    else $("#ddlDN").val("SPX");
                    if (data.type != "" && data.type == "D") { $("#ddlDN").val("DOX"); }
                    else {
                        $("#ddlDN").val("SPX");
                        OpenPiecesDetails(data.type); 
                        
                    }
                    if ($("#hdnPType").val() == "I") {
                        // $('#trCngState').hide();
                    }
                    //else
                    //    $('#trCngState').show();

                    //Added by pallavi
                    destinationcontextkey =
                        $("#hdnUserCompCode").val() +
                        "," +
                        $("#hdnPType").val() +
                        "," +
                        $("#hdnUserContrycode").val();

                    if ($("#CUSTOMER_LOGIN_DISABLE_DOMESTIC_FIELD").val() == "TRUE" && $("#Branch_Franch").val() == "C" && $("#hdnPType").val() == "D") {
                        $("#txtVendor").prop("disabled", true);
                        $("#txtservName").prop("disabled", true);
                        $("#chkCommerical").prop("disabled", true);
                        $("#ISMedicalCharges").prop("disabled", true);
                        //$("#consigtel1").prop("disabled", true);
                        //$("#consigmobile").prop("disabled", true);
                        $("#CongIECNo").prop("disabled", true);
                        $("#CongGSTNo").prop("disabled", true);
                        $("#ConsDocType").prop("disabled", true);
                        $("#shipIECNo").prop("disabled", true);
                    } else {
                        $("#txtVendor").prop("disabled", false);
                        $("#txtservName").prop("disabled", false);
                        $("#chkCommerical").prop("disabled", false);
                        $("#ISMedicalCharges").prop("disabled", false);
                        //$("#consigtel1").prop("disabled", false);
                        //$("#consigmobile").prop("disabled", false);
                        $("#CongIECNo").prop("disabled", false);
                        $("#CongGSTNo").prop("disabled", false);
                        $("#ConsDocType").prop("disabled", false);
                        $("#shipIECNo").prop("disabled", false);
                    }


                } else {
                    swal("Product not valid", "", "error");
                    $("#hdndoctype").val("");
                    $("#hdnreqcontent").val("");
                    $("#hdnreqshipval").val("");
                }
                Getweights();
                if (typeof (EnableDisableWeights) == 'function') {
                    EnableDisableWeights($("#ddlDN").val()); //XN-577
                }
                if (typeof (EnableDisableShipmentValue) == 'function') {
                    EnableDisableShipmentValue($("#ddlDN").val()); //XN-751
                }
                // if (typeof (ShowExportCompliance) == 'function') {
                // ShowExportCompliance(); 
                // }
            }
        });
    }
    else {
        $("#hdnPcode").val('');
        $("#txtProduct").val('');
    }
}
var PiecesDetailsexecuted = false;
var OpenPiecesDetails = (function (type) {
    return function () {
        if (!PiecesDetailsexecuted) {           
            if (type != "" && type == "D") {  }
            else {
                PiecesDetailsexecuted = true;
                $("#headingOne4").click();
            }
        }
    };
})();

function getVend() {

    var Vendcode = $("#Vendorcode").val();
    var Vendname = $("#txtVendor").val();
    if (Vendcode != null && Vendcode != "") {
        $.ajax({
            url: "/Service3/getVendor",
            type: "POST",
            data: JSON.stringify({ code: Vendcode }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.code != null && data.code != "") {
                    $("#txtVendor").val(data.name);
                    $("#Vendorcode").val(data.code);
                    if ($("#txtservName").val() != null) {
                        if ($("#VENDOR_SERVICE").val() == "FALSE")
                            $("#Service_ContextKey").val(
                                contextkey + "," + data.code + "," + "" + "," + "0"
                            );
                        getpinmapservice();
                    }
                } else {
                    if ($("#VENDOR_SERVICE").val() == "FALSE")
                        $("#Service_ContextKey").val(
                            contextkey + "," + $("#Vendorcode").val() + "," + "" + "," + "0"
                        );
                    swal("Vendor not valid", "", "error");
                }
                S_H_SpecialServicesAccrd(true); //XL-835
                Getweights();
                let PincodeWithVendor = $("#PincodeWithVendor").val() || "";
                if (typeof (getPin) == 'function') {
                    if (PincodeWithVendor.toUpperCase() == "YES") {
                        getPin("Vendorcode");
                    }
                }
            }
        });
    }
}

function getpinmapservice() {
    var morg = $("#shiporigincode").val();
    var mdest = $("#hdnConsigdestCode").val();
    var mvend = $("#Vendorcode").val();
    var mpin = $("#consigpin").val();
    $.ajax({
        url: "/Service3/getserviceonpin",
        type: "POST",
        data: JSON.stringify({
            morg: morg,
            mdest: mdest,
            mvend: mvend,
            mpin: mpin
        }),
        dataType: "json",
        contentType: "application/json;charset=utf-8",
        success: function (data) {
            if (data.name != "") {
                $("#txtservName").val(data.name);
            }
        }
    });
}

function getDest() {
    var code = $("#hdnConsigdestCode")
        .val()
        .trim();
    var name = $("#consigdest").val(); //XN-710
    if (code != "" && name != "") {
        $.ajax({
            url: "/shipper/GetOrigin",
            type: "POST",
            data: JSON.stringify({ OCode: code }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.branchCode != null && data.branchCode != "") {
                    $("#consigdest").val(data.branchName);
                    $("#hdnConsigdestCode").val(data.branchCode);
                    if (data.branchStateCode != "") {
                        $("#consigneestatecode").val(data.branchStateCode);
                    }
                    //XN-483
                    if ($("#consigadd4").val() == "") {
                        if (data.branchStatName != "")
                            $("#consigadd4").val(data.branchStatName);
                        else $("#consigadd4").val("");
                    }
                    //XN-483
                    $("#Consgcountry").val(data.branchCountryName);
                    $("#ConsigStateContextKey").val(
                        contextkey + "," + data.branchCountryName
                    );
                    $("#CompContextkey").val(contextkey + "," + data.branchCode);
                    $("#consigneecountrycode").val(data.branchCountryCode); //added by pallavi
                    $("#consigpin").attr('maxlength', data.ZIP_SIZE);

                    if ($("#GIFTDECLARATION").val() == "TRUE" && data.branchCountryCode == "US" && ($("#Format").val().includes("C2C")|| ($("#Buisness_Type").val() == "C2C"))) {
                        $("#lblAwbPrintGD").show();
                    }

                    let isHSCodeStartsWith73 = Invoice.some(item =>
                        item.HSCode && item.HSCode.startsWith("73")
                    );
                    if (($("#GIFTDECLARATION").val() == "TRUE") && $("#consigneecountrycode").val() == "US" && isHSCodeStartsWith73 &&
                        $("#Buisness_Type").val() == "C2C") {
                        //  alert('5');
                        $("#lblAwbPrintCD").show();
                    } else {
                        //  alert('6');
                        $("#lblAwbPrintCD").hide();
                    }

                    if ($("#TranShipmentFlag").val() == "true" && data.TranShipment) {
                        $("#TranShipment").val(data.TranShipment);
                        $("#ddlManifestType").val("T");
                    }
                    else {
                        $("#TranShipment").val("FALSE")
                    }


                } else {
                    swal("Destination not valid", "", "error");
                }
                if (typeof (SetTaxPaidby) == 'function') {
                    SetTaxPaidby();
                }
            }
        });
    }
    //XN-710
    else {
        $("#hdnConsigdestCode").val('');
        $("#consigdest").val('');
        $("#hdndesttype").val('');
    }
    //XN-710
}

var TargetUrl = "/shipEntry/BindShipTable";
// GetAjaxWitoutDataPassing(TargetUrl, BindbookTable);  comment by pallavi 16/05/2020 for speed

function Addform() {
    document.location = "/ShipEntry/BookShipEntry";
}

function BindbookTable(data, type) {
    if (data != null) {
        if (type == "success") {
            $("#Book_tbl").DataTable({
                data: data,
                bDestroy: true,
                columns: [
                    {
                        render: function (data, type, row, meta) {
                            return (
                                '<input type="checkbox" class="select-checkbox" id="chk_' +
                                row.awbno +
                                '" value="' +
                                row.awbno +
                                '" onclick="return RowCheck(this)"  />'
                            );
                        }
                    },
                    { data: "awbno", className: "Code headcol" },
                    { data: "bookdate" },
                    { data: "customer_code" },
                    { data: "customer_name" },
                    { data: "consignee_name" },
                    { data: "destination" },
                    { data: "actl_weight" },
                    {
                        className: "headcol2",
                        mRender: function (data, type, row, meta) {
                            return (
                                "<a href='#' title='Edit' class='btn-transparent btn-xs text-info' data-placement='top' data-toggle='tooltip' title='Edit' onclick='Edit(this)'><i class='far fa-pencil'></i></a>" +
                                "<a href='#' title='Delete' class='btn-transparent btn-xs text-danger' data-placement='top' data-toggle='tooltip' title='Delete' onclick='Delete(this)'><i class='far fa-trash far fa-white'></i></a>"
                            );
                            //"<a href='#' title='HoldUnhold' id='holdunhold" + row.awbno + "' class='btn-transparent btn-xs' data-placement='top' data-toggle='tooltip' title='Hold' onclick='HoldUnhold(this)'><i class='far fa-play' style='color:yellowgreen;' id='holdiconId_" + row.awbno + "' value='" + row.isHold + "'></i></a>"

                            //"<a href='#' title='Unhold' class='btn-transparent btn-xs' data-placement='top' data-toggle='tooltip' title='Unhold' onclick='Unhold(this)'><i class='far fa-play'></i></a>"
                        }
                    }
                ],
                dom:
                    "<'row'<'col-sm-6'B><'col-sm-12 customAppendClass'f>><'row'<'table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
                columnDefs: [
                    { orderable: false, targets: [0, 8] },
                    { searchable: false, targets: [0, 8] }
                ],
                pagingType: "full_numbers",
                select: { style: "multi", selector: "td:first-child" },
                language: {
                    paginate: {
                        next: ">",
                        previous: "<",
                        first: "<<",
                        last: ">>"
                    },
                    aria: {
                        paginate: {
                            next: "Next",
                            previous: "Previous",
                            first: "First",
                            last: "Last"
                        }
                    },
                    sLengthMenu:
                        '<label class="btn btn-sm btn-primary" style="padding: 3.5px 12px !important; border-radius: 0px;color:white ! important;">Items</label>' +
                        "_MENU_" +
                        "</div>"
                },
                buttons: [
                    {
                        extend: "excelHtml5",
                        exportOptions: {
                            columns: [1, 2, 3]
                        }
                    },
                    {
                        extend: "csvHtml5",
                        exportOptions: {
                            columns: [1, 2, 3]
                        }
                    },
                    {
                        extend: "pdfHtml5",
                        exportOptions: {
                            columns: [1, 2, 3]
                        }
                    },
                    {
                        extend: "print",
                        exportOptions: {
                            columns: [1, 2, 3]
                        }
                    }
                ],
                initComplete: function () {
                    var $buttons = $(".dt-buttons").hide();
                    $("li a").on("click", function (e) {
                        var btnClass = $(this)
                            .parent()
                            .attr("id")
                            ? ".buttons-" +
                            $(this)
                                .parent()
                                .attr("id")
                            : null;
                        if (btnClass) $buttons.find(btnClass).click();
                    });
                }
            });

            //column wise search functioanlity
            $("#Book_tbl tfoot th").each(function () {
                var title = $("#Book_tbl tfoot th")
                    .eq($(this).index())
                    .text();
                if (title != "" && title != "Action") {
                    $(this).html(
                        '<input type= "text" class="form-control" style="border-radius: 3px;"/>'
                    );
                }
            });

            var Shiptable = $("#Book_tbl").DataTable();
            Shiptable.columns().every(function () {
                var shipcolumn = this;
                var searchtext = $(this.footer()).find("input");
                $(this.footer())
                    .find("input")
                    .on("keyup change", function () {
                        shipcolumn.search(this.value).draw();
                    });

                searchtext.on("click", function (e) {
                    e.stopPropagation();
                });
            });
        }
    }
}

var arr = [];
function CheckAll(obj) {
    if (arr.length > 0) {
        arr = [];
    }
    var checktable = $("#Book_tbl").DataTable();
    var rowcollection = checktable.$(".select-checkbox", { page: "all" });

    for (var i = 0; i < rowcollection.length; i++) {
        var cls = rowcollection[i].id;
        if (obj.checked) {
            $("#" + cls).prop("checked", "checked");
            arr.push(rowcollection[i].value);
        } else {
            $("#" + cls).prop("checked", "");
            arr.pop(rowcollection[i].value);
        }
    }
    //console.log(rowcollection)
    //console.log(arr);
}
function RowCheck(obj) {
    var rowValue = obj.value;
    if (!obj.checked) {
        for (var i = 0; i < arr.length; i++) {
            if (arr[i] != null) {
                if (arr[i] == rowValue) {
                    arr.splice(i, 1);
                }
            }
        }
    } else {
        arr.push(rowValue);
    }
    //console.log(arr);
}

function Edit(obj) {
    var AWBNo = $(obj)
        .closest("tr")
        .find(".Code")
        .html();
    window.location.href =
        "/ShipEntry/Edit_shipEntry?AWBNo=" + AWBNo + "&Type=BookEntry";
}
function Delete(obj) {
    var CCode = $(obj)
        .closest("tr")
        .find(".Code")
        .html();
    var DeleteTargetUrl = "/ShipEntry/Delete";
    swal(
        {
            title: "Do you want to delete this record ?",
            type: "warning",
            showCancelButton: true,
            confirmButtonClass: "btn-danger",
            confirmButtonText: "Yes",
            cancelButtonText: "No",
            closeOnConfirm: false,
            closeOnCancel: true
        },
        function (isConfirm) {
            if (isConfirm) {
                $.ajax({
                    type: "POST",
                    url: DeleteTargetUrl,
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: JSON.stringify({ AWBNo: CCode }),
                    success: function (data) {
                        // console.log("data", data);
                        swal({ title: data, text: "", type: "success" }, function () {
                            GetAjaxWitoutDataPassing(TargetUrl, BindbookTable);
                        });
                    }
                });
            } else {
                swal("Cancelled", "", "error");
            }
        }
    );
}

$("#ddlCourierName").on("keydown", function (e) {
    AutoComplete("ddlCourierName", "28", "CourierKey", "ddlCourier", e.keyCode);
});

$("#courierpnl").on("click", function () {
    BindCourierTable($("#CourierKey").val(), "ddlCourierName", "ddlCourier"); // Added by pallavi
    SetFieldExecNameCode("ddlCourierName", "ddlCourier", "pnlfieldexec");
    $("#pnlfieldexec").modal();
});

$("#txtpayTerm").on("keydown", function () {
    if ($("#txtpayTerm").val() == "R") {
        $("#CashRecieptNo").prop("disabled", true);
        $("#txtRecivedAmount").prop("disabled", true);
        $("#CashRecieptDate").prop("disabled", true);
    } else {
        $("#CashRecieptNo").prop("disabled", false);
        $("#txtRecivedAmount").prop("disabled", false);
        $("#CashRecieptDate").prop("disabled", false);
    }
});

// XL-522

$("#txtpayTerm").change(function () {
    SHInvoiceDiv("#txtpayTerm");
});

function SHInvoiceDiv(ddl) {

    if ($("#txtInvoice").length) {
        if ($("#txtInvoice").text() != "" && $("#txtInvoice").text() != "0") {
            $("#chkGenerateInvoice").attr("disabled", "disabled");
        }
    }

    var selectedvalue = $(ddl).val();
    if ($("#Branch_Franch").val() == "C") {
        $("#divCashInvoice").hide();
    }
    else if (selectedvalue == "C" || selectedvalue == "Q" || selectedvalue == "G") {
        $("#divCashInvoice").show();
    } else {
        $("#divCashInvoice").hide();
    }

    ////XL-898
    //if (selectedvalue == "C" || selectedvalue == "Q") {
    //    $("#txtTotalCharges").prop("readonly", false);
    //}
    //else {
    //    $("#txtTotalCharges").val('');
    //    $("#txtTotalCharges").prop("readonly", true);
    //}
    ////XL-898
}

$("#chkAwbNoEnable").change(function () {
    if (this.checked) {
        $("#txtAWBNo").prop("disabled", false);
    } else {
        $("#txtAWBNo").prop("disabled", true);
    }
});
// XL-522

// XL-718

$("#csbtypes").change(function () {
    DisableADCode("#csbtypes")
});

function DisableADCode(ddl) {

    //if ($('#txtInvoice').length) {
    //    if ($('#txtInvoice').text() != "" && $('#txtInvoice').text() != "0") {
    //        $('#chkGenerateInvoice').attr("disabled", "disabled");
    //    }
    //}
    var selectedvalue = $(ddl).val();
    if (selectedvalue == "CSB5") {
        $("#txtAdCode").prop('disabled', false);
    }
    else {
        $("#txtAdCode").prop('disabled', true);
        //$("#txtAdCode").val('');
    }
}

function GetDocNo() {


    // XL - 809

    if ($('#csbtypes').val() == "CSB4") {
        if ($("#InvDate").val() != "") {
            var date = $("#InvDate").val().toString();
            var divide = date.includes('/') ? date.split('/') : date.split('-');
            var newDate = divide[0] + divide[1] + divide[2].substring(2, 4);
        }
        else {
            var date = $("#txtKeydate2").val().toString();
            var divide = date.includes('/') ? date.split('/') : date.split('-');
            var newDate = divide[0] + divide[1] + divide[2].substring(2, 4);
        }

        var DepartmentNo = "CSB4/ASP/NGST/";

        $("#txtDepartmentNo").val(DepartmentNo += newDate);
        // XL - 809
    }
    else {
        var DepartmentNo = ""

        if ($("#csbtypes").val() == "FBA")
        {
            DepartmentNo = $("#csbtypes").val() + "/";
        }
        else if ($("#csbtypes").val() != "") {
            DepartmentNo = $("#csbtypes").val().replace("B", "").replace("V", "") + "/";
        }
        else {
            DepartmentNo = "-/";
        }

        if (document.querySelector('input[name="GST_Invoice"]:checked').value == "1") {
            DepartmentNo += "G/";
            //$("#InvNo").focus();
        }
        else {
            DepartmentNo += "N/";
        }

        if ($("#Terms").val() != "") {
            DepartmentNo += $("#Terms").val() + "/";
        }
        else {
            DepartmentNo += "-/";
        }

        if ($("#Bond_UT").val() != "N") { //XN-659
            DepartmentNo += $("#Bond_UT").val() + "/";
        }
        else {
            DepartmentNo += "-/";
        }

        if ($("#e_Comm").is(":checked")) {
            DepartmentNo += "E/";
        }
        else {
            DepartmentNo += "-/";
        }

        if ($("#MEIS_Scheme").is(":checked")) {
            DepartmentNo += "M/";
        }
        else {
            DepartmentNo += "-/";
        }

        if ($("#Total_IGST").val() == "" || $("#Total_IGST").val() == "0.00") {
            DepartmentNo += "0/";
        }
        else {
            DepartmentNo += $("#Total_IGST").val() + "/";
        }

        if ($("#InvDate").val() != "") {
            var date = $("#InvDate").val().toString();
            var divide = date.split('/');
            var newDate = divide[0] + divide[1] + divide[2].substring(2, 4);  
            DepartmentNo += newDate;
        }
        else {
            //if (document.querySelector('input[name="GST_Invoice"]:checked').value == "1") {
            //    var validate = validateForm(["#InvDate: Invoice date cannot be blank"])
            //}
            //else {
            DepartmentNo += "-/";
            // }
        }

        //if ($("#InvNo").val() == "") {
        //    if (document.querySelector('input[name="GST_Invoice"]:checked').value == "1") {
        //        var validate = validateForm(["#InvNo: Invoice No cannot be blank"])
        //    }
        //}

        $("#txtDepartmentNo").val(DepartmentNo);
    }
}

$("#btnfdxcancel").click(function () {
    $("#btnReport").modal('hide');
});

$(document).ready(function () {
        //XL-718
        S_H_SpecialServices();
        DisableADCode("#csbtypes");


        var url = window.location.pathname.split("/");
        var action = url[2];
        if (action == 'Edit_shipEntry') {
            $("#chkAwbNoEnable").prop('disabled', true);

            if ($('#IsKyc').val().toUpperCase() == "TRUE") {
                if ($("#CustomerKYCPresent").prop("checked"))
                    document.getElementById("iskycavailable").innerHTML = "KYC Available";
                else
                    document.getElementById("iskycavailable").innerHTML = "KYC Not Available";
            }
            if (($('#IsKyc').val().toUpperCase() == "TRUE") && ($("#IsKYCMandatory").val().toUpperCase() == "TRUE") ) {
                if ($("#ShipperKYCPresent").prop("checked"))
                    document.getElementById("iskycavailable").innerHTML = "KYC Available";
                else
                    document.getElementById("iskycavailable").innerHTML = "KYC Not Available";
            }

        }
        //XL-718
        if (typeof (EnableDisableShipmentValue) == 'function') {
            EnableDisableShipmentValue($("#ddlDN").val()); //XN-751
        }

    
    //XL-718
    if (typeof (EnableDisableShipmentValue) == 'function') {
        EnableDisableShipmentValue($("#ddlDN").val()); //XN-751
    }


    CustDetailsObj.cust_code = $("#custCode").val() || null;
    CustDetailsObj.cust_Kyc = $("#CustomerKYCPresent").prop("checked") || false;
    CustDetailsObj.shipper_Kyc = $("#ShipperKYCPresent").prop("checked") || false;
    CustDetailsObj.co_courier = $("#CustomerCo_Courier").val() || false;
    
    if (action != 'ShipEntryList' && action !='Edit_shipEntry') {
        ShipDetails();
    }
    //let resetCustObj = CustDetailsObj;
    showdlabel($("#txtAWBNo").val());
});

//XL-718
$(".chkspecialserv").change(function () {

    var div = $(this).attr('id').replace('chk', 'div');
    if ($(this).is(":checked")) {
        $('#' + div).show();
    }
    else {
        $('#' + div).find('input, select, textarea').each(function () {
            $(this).attr('type') == "checkbox" ? $(this).attr('checked', false) : $(this).prop("tagName") == "INPUT" ? $(this).val('') : $(this).prop("tagName") == "SELECT" ? $(this).val('') : "";
        });
        $('#' + div).hide();
    }
});

function S_H_SpecialServices() {
    $('input:checkbox.chkspecialserv').each(function () {
        var div = $(this).attr('id').replace('chk', 'div');
        if ($(this).is(":checked")) {
            $('#' + div).show();
        }
        else {
            $('#' + div + ' input[type=text]').each(function () {
                $(this).val('');
            });
            $('#' + div + ' select').each(function () {
                $(this).val('');
            });
            $('#' + div + ' input[type=checkbox]').each(function () {
                $(this).attr('checked', false);
            });
            $('#' + div).hide();
        }
    });
}


$('#bsobrokername').autocomplete({
    source: function (request, response) {
        $.ajax({
            url: "/AutoComplete/GetBSO",
            type: "GET",
            data: { prefix: request.term },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {

                if (data != "No matching found..!") {
                    response($.map(data, function (item) {
                        return { value: item };
                    }));
                }
            }
        });
        return false;
    },
    minLength: 1,
    autoFocus: true,//autofocus 15/3/19
    select: function (event, ui) {
        $("#bsobrokername").val(ui.item.value);
    }
});

$('#bsobrokername').on("autocompleteclose", function (event, ui) {
    var BrokerName = $('#bsobrokername').val();
    if (BrokerName != null && BrokerName != "") {
        var arr = [];
        arr = BrokerName.split('|');

        if (arr.length > 0) {
            $('#bsobrokername').val(arr[0]);
            $('#bsobrokercode').val(arr[1]);
            BSODetails();
        }

    }
});

// XL-718
function BSODetails() {
    var BSOCode = $('#bsobrokercode').val();
    if (BSOCode != "" && BSOCode != null) {
        $.ajax({
            url: "/ShipEntry/GetBSODetails",
            type: "GET",
            data: { "BSOCode": BSOCode },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {

                // if (data.bsobrokercode != null && data.bsobrokercode != "") {
                if (data.bsobrokername != null && data.bsobrokername != "") {
                    $("#bsocontactname").val(data.bsocontactname);
                    $("#country_territory").val(data.country_territory);
                    $("#country_code").val(data.country_code);
                    $("#bso_address1").val(data.bso_address1);
                    $("#bso_address2").val(data.bso_address2);
                    $("#bso_statecode").val(data.bso_statecode); //XL-880
                    $("#bso_city").val(data.bso_city);
                    $("#bso_postalcode").val(data.bso_postalcode);
                    $("#bso_phoneno").val(data.bso_phoneno);
                }
                else {
                    swal('BSO Broker is not valid..!', '', 'error');
                }
            }
        });
        return false;
    }
}

function GetBsoValidation() {
    var txt = "";

    if ($("#chkBSOBroker").is(':checked')) {

        txt += ',#bsobrokername :BSO Company Name field is required,#bsocontactname:BSO Contact Name field is required, #country_territory:BSO Country field is required, #bso_address1:BSO Address Line 1 field is required,#bso_statecode:BSO State Code field is required,#bso_city:BSO City field is required, #bso_postalcode:BSO Postal Code field is required, #bso_phoneno:BSO Phone No field is required,#bso_city:BSO City field is required' 
    }
    if ($("#chkDangerousgd").is(':checked')) {

        txt += ',#Dangergd :Dangerous Goods field is required'
    }
    if ($("#chkDryIce").is(':checked')) {

        txt += ',#Totalwt :Total Dry ice Weigh field is required'
    }
    //if ($("#chkSatdelv").is(':checked')) {

    //    txt += ',#satddil :Saturday Delivery field is required'
    //}
    if ($("#chkAlcohol").is(':checked')) {

        txt += ',#AlcoholPck :Alcohol Packaging field is required,#AlcoholCnt :Alcohol Contents field is required'
    }
    //if ($("#chkLithBattrs").is(':checked')) {

    //    var $checkboxes = $('#divLithBattrs input[type="checkbox"]');
    //    var countCheckedCheckboxes = $checkboxes.filter(':checked').length;
    //    if (!countCheckedCheckboxes > 0) {
    //        txt = ',#bsobrokername :BSO Company Name field is required'
    //    }
    //}

    if ($("#chkInsuCvrg").is(':checked')) {
        txt += ',#Insurance_value :Insurance Value is Required';
    }
    if ($("#chkHoldAtLocation").is(':checked')) {

        txt += ',#HAL_locationId:location id is req,#HAL_locationType:location type is req'
    }

    return txt
}

//XL-952
function GetCustomerDetails() {

    var PickNo = $('#txtRefer').val();
    if ($("#hdnmodeId").val().toLowerCase().trim() != "update") {
        if (PickNo != "" && PickNo != null) {

            var EditTargetUrl = '/PickUp/EditPickUp';
            $.ajax({
                type: "POST",
                url: EditTargetUrl,
                contentType: "application/json; charset=utf-8",
                dataType: "Json",
                data: JSON.stringify({ PickNo: PickNo }),
                success: function (data) {
                    if (data != null || data != "") {
                        if (data.Resp_Code == "0" && data.lblSrNo != null) {
                            $("#custCode").val(data.Customer_Code);
                            $("#custName").val(data.Customer_Name);
                            //Shipper
                            let NOT_FILL_AWB_PICKUP_SHIPPER_DETAILS = $("#NOT_FILL_AWB_PICKUP_SHIPPER_DETAILS").val() || "";

                            if (NOT_FILL_AWB_PICKUP_SHIPPER_DETAILS.toUpperCase() != "TRUE") {
                                $("#shipadd1").val(data.PickupFromAdd1);
                                $("#shipadd2").val(data.PickupFromAdd2);
                                $("#shipadd4").val(data.PickupFromAdd3);
                                $("#shipadd3").val(data.PickupFromCity);
                                $("#shipname").val(data.PickupFromComp);
                                $("#shipperson").val(data.PickupFromCont);
                                $("#shipmobile").val(data.PickupFromTel);
                            }

                            //Consignee
                            $("#consigadd1").val(data.PickupForAdd1);
                            $("#consigadd2").val(data.PickupForAdd2);
                            $("#consigadd4").val(data.PickupForAdd3);
                            $("#consigadd3").val(data.PickupForCity);
                            $("#consigname").val(data.PickupForComp);
                            $("#consigperson").val(data.PickupForCont);
                            $("#consigpin").val(data.txtzipcode);
                            $("#consigmobile").val(data.PickupForTel);

                            $("#ddlCourierName").val(data.CourierName);
                            $("#ddlCourier").val(data.CourierCode);

                            $("#txtVendor").val(data.ddlvendname);
                            $("#Vendorcode").val(data.ddlvend);
                            $("#txtservName").val(data.txtservice);
                            $("#consigdest").val(data.destination);
                            $("#hdnConsigdestCode").val(data.consgDest);
                            $("#txtContent").val(data.content);
                            $("#txtInstruction").val(data.Instrcution);
                            $("#txtactualWeight").val(data.Weight);
                            $("#txtPieces").val(data.txtpcs);
                            $("#txtShipment_Value").val(Number(data.shipmentvalue).toFixed(2)); //XN-1260
                            $("#consigmail").val(data.PickupForEmail);
                            //190540
                            data.chkODA == true ? $("#chkODA").prop("checked", true) : $("#chkODA").prop("checked", false); 
                            $("#csbtypes").val(data.CSB_Type);
                            LoadPickupPerforma();
                        }
                        //else {
                        //    swal("No Data found..!", '', 'error');
                        //}
                    }
                },
                error: function (data) {
                    console.log("Error:AwbEntry:txtRefer Change");
                }
            });
        }
    }
}
//XL-952

//XL-719
function GetODADetails(apiname, vendorcode) {

    var Postal = $('#consigpin').val();
    var CountryCode = $('#hdnConsigdestCode').val();
    var City = $('#consigadd3').val() || "";
    var StateCode = $('#consigadd4').val() || "";
    var shippin = $('#shippin').val() || "";
    var shiporigincode = $('#shiporigincode').val() || "";
    var shiporigincity = $('#shipadd3').val() || "";
    var shipstate = $('#shipadd4').val() || "";
    var prodcode = $('#hdnPcode').val() || "";

    let isvalid = true;

    let mapping = {
        "FEDEX": {
            required: {
                //postal: Postal,
                countrycode: CountryCode,
                apiname: apiname
            }
        },
        "UPS": {
            required: {
                postal: Postal,
                countrycode: CountryCode,
                apiname: apiname,
                city: City
                //statecode: StateCode
            }
        },
        "UPSAUTH": {
            required: {
                postal: Postal,
                countrycode: CountryCode,
                apiname: apiname,
                city: City
                //statecode: StateCode
            }
        },
        "FEDEX_REST": {
            required: {
                //postal: Postal,
                countrycode: CountryCode,
                apiname: apiname
            }
        },
        "DHL": {
            required: {
                postal: Postal,
                countrycode: CountryCode,
                apiname: apiname
            }
        },
        "DHL_LSPS": {
            required: {
                postal: Postal,
                countrycode: CountryCode,
                apiname: apiname
            }
        },
        "DHL_LSPS_REST": {
            required: {
                postal: Postal,
                countrycode: CountryCode,
                apiname: apiname
            }
        },
        "MYDHL": {
            required: {
                postal: Postal,
                city: City,
                countrycode: CountryCode,
                apiname: apiname
            }
        }
    }

    if (mapping[apiname] && mapping[apiname.toUpperCase()] === null || mapping[apiname.toUpperCase()] === undefined) {
        isvalid = false;
    }

    if (isvalid) {
        Object.values(mapping[apiname.toUpperCase()]["required"]).some(function (obj) {
            if ((obj == "" || obj == null || obj == undefined) && isvalid) {
                isvalid = false
            }
        })
    }
    
    if (!$('#chkODA').is(":checked")) {
        if (isvalid) {
            $.ajax({
                url: "/Help/ODADetails",
                type: "GET",
                data: {
                    "PostalCode": Postal, "CountryCode": CountryCode, "ApiName": apiname, "VendCode": vendorcode, "City": City, "StateCode": StateCode,
                    "shippin": shippin, "shiporigincity": shiporigincity, "shipstate": shipstate, "prodcode": prodcode, "shipcountry": shiporigincode
                },
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                success: function (data) {
                    if (data != null) {
                        if (data.Outofdelivery) {
                            $('#addfield8').val(data.OdaDescription);
                            $('#chkODA').prop("checked", true);
                            toastr.success("Shipment is ODA");
                            getChargesDetail();
                        }
                        else if (data.Status_Message != null && data.Status_Message != "") {
                            toastr.error(data.Status_Message);
                        }
                    }
                    else {
                        toastr.error("Shipment ODA not available");
                    }
                }
            });
        }
    }
}
//XL-719

//XN-579
function CustomRoundOff(value, nearestto) {
    var value = Math.ceil(value / nearestto) * nearestto;
    return value.toFixed(3);
}
//XN-579

//XL-984
function validateDHL(type, dox_ndox) {
    var message = "";
    if (dox_ndox == "SPX") {
        let isnum = /^\d+$/.test($('#HSCode').val());
        if (type == "AddEdit") {
            if (!isnum)
                message += "</br>HSCode should be numeric..!";
            else {
                if (![6, 8, 10, 12].includes($('#HSCode').val().length))
                    message += "HSCODE should be 6 or 8 or 10 or 12 digit..!";
            }

            if ($('#inv_weight').val() == "")
                message += "</br>Weight cant be blank..!";

        }

        if (type == "Save") {
            //XN-788
            var options = document.getElementById("containerno");
            var optArray = [];
            for (var i = 0; i < options.length; i++) {
                optArray.push(options[i].text);
            }

            var Array = [];
            $('#tblperforma .ContainerNo').each(function () {
                Array.push($(this).text());
            });

            let tblArray = [...new Set(Array)];

            let difference = optArray.filter(x => !tblArray.includes(x));

            if (difference.length > 0)
                message += "</br>No. Of Box  are not equal as that of Pieces..!";
            else {
                difference = tblArray.filter(x => !optArray.includes(x));
                if (difference.length > 0)
                    message += "</br>No. Of Box  are not equal as that of Pieces..!";
            }
            //XN-943
            if (Number($("#txtShipment_Value").val()) > 50000 || $("#chkCommerical").is(":checked")) {
                if (!$("#Pay_on_IGST").is(":checked") && $("#Bond_UT").val() != "B") {
                    message = "Please select Pay of IGST or Against Bond option in Bond/UT";
                }
                if ($("#Pay_on_IGST").is(":checked") && $("#Bond_UT").val() == "B") {
                    message = "Cannot select Against Bond option in Bond/UT when Pay of IGST is selected";
                }
            }
            //XN-943
            //XN-788
        }
    }
    return message;
}
//XL-984

// Get QueryString Value.
function GetParameterValues(param) {
    var url = window.location.href.slice(window.location.href.indexOf('?') + 1).split('&');
    for (var i = 0; i < url.length; i++) {
        var urlparam = url[i].split('=');
        if (urlparam[0] == param) {
            return urlparam[1];
        }
    }
}
// Get QueryString Value.

//XN-710
function PrintAwb(PrintType, AWB) {
    var currentAwbno = AWB;
    var rdbvalue = false;
    //var PrintType = "awb";
    //if ($("#rptexcel").prop('checked')) {
    //    rdbvalue = true;
    //    rdbvalue = "xlsx";
    //}
    //else {
    //    rdbvalue = false;
    //    rdbvalue = "pdf";
    //}
    rdbvalue = "pdf";
    var formval = rdbvalue;
    var mFrom = "0";
    var mTo = "0";
    var downloadtype = $("#attachment").prop('checked') == false ? "inline" : "attachment";
    switch (PrintType.trim()) {
        case "awb":
            window.open("/pdfreport.aspx?prttype=mawbno&prtvalue=" + currentAwbno + "&ContentType=" + downloadtype, "_blank")
            break;
        case "label":
            window.open("/pdfreport.aspx?prttype=mawbno&prtvalue=" + currentAwbno + "&type=l&ContentType=" + downloadtype + "&mFrom=" + mFrom + "&mTo=" + mTo, "_blank")
            break;
        case "inv":
            window.open("/pdfreport.aspx?prttype=pinv&prtvalue=" + currentAwbno + "&form=" + formval + "&ContentType=" + downloadtype, "_blank")
            break;
        case "payInv":
            window.open("/pdfreport.aspx?prttype=taxinv&prtvalue=" + currentAwbno, "_blank")
            break;
        case "rcp":
            window.open("/pdfreport.aspx?prttype=mawbno&prtvalue=" + currentAwbno + "&type=R&ContentType=" + downloadtype, "_blank")
            break;
        case "invoice":
            window.open("/pdfreport.aspx?prttype=pinv&prtvalue=" + currentAwbno + "&form=" + formval + "&performaType=B&ContentType=" + downloadtype, "_blank")
            break;
        case "label1":
            window.open("/pdfreport.aspx?prttype=mawbno&prtvalue=" + currentAwbno + "&type=l1&ContentType=" + downloadtype, "_blank")
            break;
        case "APIINV":
            window.open("/pdfreport.aspx?prttype=APIINV&prtvalue=" + currentAwbno + "&ContentType=" + downloadtype, "_blank")
            break;
        case "FRDAWB":
            window.open("/pdfreport.aspx?prttype=FRDAWB&prtvalue=" + currentAwbno + "&ContentType=" + downloadtype, "_blank")
            break;
        case "FRDBOX":
            window.open("/pdfreport.aspx?prttype=FRDBOX&prtvalue=" + currentAwbno + "&ContentType=" + downloadtype, "_blank")
            break;
        default:
            break;
    }
}
//XN-710

//XN-751
function EnableDisableShipmentValue(NonDoc) {
    
    if (NonDoc == 'DOX') {
        $('#txtShipment_Value').prop("disabled", true);
        $('#txtShipment_Value').val('');
    }
    else {
        if ($("#SHIPENTRY_SHIPMENTVALUE_ENABLEDDISABLED").val() == "true") {
            if (Invoice.length == 0) {
                $('#txtShipment_Value').prop("disabled", false);
            }
        }
        else {
            $('#txtShipment_Value').prop("disabled", false);
        }
        
    }
}
//XN-751

function getPinCodes(Pincode, OrgCode, Type) {

    if (Pincode != "") {
        $.ajax({
            url: "/Service3/getShipPincode",
            type: "POST",
            data: JSON.stringify({ code: Pincode, origin: OrgCode }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.code != null && data.code != "") {
                    $('#' + Type + 'pin').val(data.code);
                    $('#' + Type + 'add3').val(data.name);
                    $('#' + Type + 'add4').val(data.state);
                }
            }
        });
    }
}

function GetDestType(DestCode) {  //XL-846
    if (DestCode != "") {
        $.ajax({
            type: "GET",
            url: "/AutoComplete/GetDestType",
            contentType: "application/json; charset=utf-8",
            dataType: "Json",
            data: { DestCode: DestCode },
            success: function (data) {
                $('#hdndesttype').val(data);
            }
        });
    }
    else {
        $('#hdndesttype').val("");
    }
}

function GetOrgType(OrgCode) {  //XL-846
    if (OrgCode != "") {
        $.ajax({
            type: "GET",
            url: "/AutoComplete/GetOrgType",
            contentType: "application/json; charset=utf-8",
            dataType: "Json",
            data: { OrgCode: OrgCode },
            success: function (data) {

                $('#hdnorgtype').val(data);
            }
        });
    }
    else {
        $('#hdnorgtype').val("");
    }
}

function SetFocus(div) {
    var searchEles = document.getElementById(div).getElementsByTagName('*');
    for (var i = 0; i < searchEles.length; i++) {
        if (searchEles[i].tagName == 'SELECT' || searchEles[i].tagName == 'INPUT') {
            if ($("#" + searchEles[i].id).is(":visible") && !$("#" + searchEles[i].id).is(':disabled') && !$("#" + searchEles[i].id).prop('readonly')) {
                $("#" + searchEles[i].id).focus();
                break;
            }
        }
    }
}

$(document).keydown(function (e) {
    if (e.altKey && e.keyCode == 78) { AddSForm(); }
});


// program to generate random strings

// declare all characters
const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

function generateString(length) {
    let result = ' ';
    const charactersLength = characters.length;
    for (let i = 0; i < length; i++) {
        result += characters.charAt(Math.floor(Math.random() * charactersLength));
    }

    return result;
}



// MultiCheck - Always keep this block in last only
var checkList = document.getElementById('list1');
var items = document.getElementById('items');
checkList.getElementsByClassName('anchor')[0].onclick = function (evt) {
    if (items.classList.contains('visible')) {
        items.classList.remove('visible');
        items.style.display = "none";
    } else {
        items.classList.add('visible');
        items.style.display = "block";
    }

}
 // MultiCheck

function FixProduct() {

    var Prodcode = $("#hdnPcode").val();
    var contextkey = $("#CompContext").val();

    if (Prodcode != null && Prodcode != "") {

        $.ajax({
            url: "/AutoComplete/FixProduct",
            type: "GET",
            data: { prefix: Prodcode, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {

                var Prodval = data[0];

                if (Prodval != null && Prodval != "") {
                    var arr = [];
                    arr = Prodval.split('|');
                    if (arr.length > 1) {
                        $('#txtProduct').val(arr[0]);
                        $('#hdnPcode').val(arr[1]);
                        $('#hdnPType').val(arr[2]);
                        $('#txtProduct2').val(arr[0]);
                        $('#txtProduct2Code').val(arr[1]);
                        //destinationcontextkey = "@ViewBag.CompContext" + "," + $('#hdnPType').val() + "," + '@Session["Country_Code"].ToString()'
                        destinationcontextkey = $("#CompContext").val() + "," + $('#hdnPType').val() + "," + $("#hdnUserContrycode").val();
                        getProd();
                        //Getweights();
                    }
                    else {

                        if ($('#txtProduct').val() == "") {
                            $('#hdnPcode').val("");
                            $('#txtProduct2').val("");
                            return false;
                        }
                        if ($('#hdnPcode').val() == "" && $('#txtProduct').val() == "No matching found..!") {

                            $("#txtProduct").val("");
                            $("#hdnPcode").val("");
                            $('#txtProduct2').val("");
                            return false;
                        }
                        if ($('#hdnPcode').val() != "" && $('#txtProduct').val() == "No matching found..!") {

                            $("#txtProduct").val("");
                            $("#hdnPcode").val("");
                            $('#txtProduct2').val("");
                            return false;
                        }
                        if ($('#txtProduct').val() == "" && $('#txtProduct').val() == "No matching found..!") {

                            $("#txtProduct").val("");
                            $("#hdnPcode").val("");
                            $('#txtProduct2').val("");
                            return false;
                        }
                        if ($('#hdnPcode').val() == "") {
                            $('#txtProduct').val("");
                            $('#txtProduct2').val("");
                            return false;
                        }
                    }
                    checkPincode();
                }

            }
        });
    }
}

function requiredKYC_PI_FEDEX() {
    let isPerformaInvoice = false;
    let isKyc = $("#IsKyc").val() || "";
    //let MINIKYC = $("#MINIKYC").val() || "";
    if (isKyc.toLowerCase() == 'true') {
        let FEDEX_API_DOCUMENT_REQUIRED = $("#FEDEX_API_DOCUMENT_REQUIRED").val() || "";
        let prodType = $("#ddlDN").val() || "";
        let hdnapi_name = $("#hdnapi_name").val() || "";
        if (FEDEX_API_DOCUMENT_REQUIRED.toLowerCase() == 'true' && prodType.toUpperCase() == "SPX" && (hdnapi_name.toUpperCase() == "FEDEX" || hdnapi_name.toUpperCase() == "FEDEX_REST")) {
            $("table#Kyctbl tbody tr td.imagetype").each(function (i, el) {
                if ($(el).html().toUpperCase() == "K" && !isPerformaInvoice) {
                    isPerformaInvoice = true;
                }
            })

            if (!isPerformaInvoice) {
                swal("Performa Invoice is mandatory in KYC..!");
                return false;
            }
        }
    }
    return true;
}


function SendMailToBranch(awbno)
{
    
    var PageName="Ship Entry";
    var ServiceCenter = $("#Hdnloc_code").val();
    var AWBNO = awbno;
    var Prefix = "";
    var NOTIFICATION_NAME = "AWB Branch Mail Data";
    var Type = "GAD";
    var To_Email = "";
    var From_Email = "";
    var Product = "";
    var formattype = "";
    var GetMailDataType = "MD";
    $.ajax({
        type: "POST",
        url: "/Service3/SendBranchEmail",
        contentType: "application/json; charset=utf-8",
        dataType: "Json",
        data: JSON.stringify({
            PageName: PageName, ServiceCenter: ServiceCenter, AWBNO: AWBNO, Prefix: Prefix, NOTIFICATION_NAME: NOTIFICATION_NAME,
            Type: Type, To_Email: To_Email, From_Email: From_Email, Product: Product, formattype: formattype, GetMailDataType: GetMailDataType
        }),
        beforeSend: function () {

            $('.ajax-loader').css("visibility", "visible");
            $('html, body').css({
                overflow: 'hidden',
                height: '100%'
            });

        }, 
        success: function (data) {
            if (data.Resp_Code == "0")
            {
                toastr.success(data.Resp_Message);
                return false;
            }
            else
            {
                toastr.error(data.Resp_Message);
                return false;
            }
        },
        complete: function () {

            $('.ajax-loader').css("visibility", "hidden");
            $('html, body').css({
                overflow: 'auto',
            });

        }
    });
}


function ChangeCurrencyData(Type) {
    if (Type == "A") {
        $("#txtCurrOnChange").val($("#txtCurr").val());
       
    }
    else {
        $("#txtCurr").val($("#txtCurrOnChange").val());
        
    }
    $("#chngcurr").text($("#txtCurr").val());
    $("#chngcurr1").text($("#txtCurr").val());

    if ($('#UPDATEINVOICEVALUEBASEONSHIPMENT').val() == "TRUE" && $("#hdnmodeId").val() == "Save") {
        $("#txtCurr1").val($("#txtCurr").val());
    }
}

$("#shipmail").blur(function () {
    
    var email = $("#shipmail").val().trim();
    if (email.length > 0) {
        var result = email.split(";");
        for (var i = 0; i < result.length; i++) {
            if (!validateEmail(result[i])) {
                toastr.options.progressBar = true;
                toastr.options.positionClass = 'toast-bottom-center';
                toastr.error('Enter correct Email Address');

                $("#shipmail").val('');
                $("#shipmail").focus();
                setTimeout(function () {
                    $("#shipmail").focus();
                }, 10)
                return false;
            }

        }
        return true;
    }
});

$("#consigmail").blur(function () {
    var email = $("#consigmail").val().trim();
    if (email.length > 0) {
        var result = email.split(";");
        for (var i = 0; i < result.length; i++) {
            if (!validateEmail(result[i])) {
                toastr.options.progressBar = true;
                toastr.options.positionClass = 'toast-bottom-center';
                toastr.error('Enter correct Email Address');

                $("#consigmail").val('');
                setTimeout(function () {
                    $("#consigmail").focus();
                }, 10)
                
                return false;
            }

        }
        return true;
    }
});

function validateEmail(field) {
    var regex = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,6}\b/i;      //187876
    return (regex.test(field) && field.indexOf('@') === field.lastIndexOf('@')) ? true : false;     //185537

    //return (regex.test(field)) ? true : false;
}


//Get Volume Discount Data
function GetVolumeDiscount() {

    var VendorCode = $("#Vendorcode").val();
    var Service = $("#txtservName").val();
    var custcode = $('#custCode').val();

    if ($("#VOLUMEDISCOUNTFLAG").val() == "true" && custcode != "" && Service != "" && VendorCode != "") {
        $.ajax({
            url: "/ShipEntry/GetCust_VolDiscount",
            type: "GET",
            data: { "CustCode": custcode, "VendorCode": VendorCode, "Service": Service },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.Resp_Code == "0") {
                    $('#VolumeDiscountval').val(data.Discount_Per);
                    $('#showDiscountlbl').text(data.Discount_Per);
                }
                else {
                    $('#VolumeDiscountval').val("0");
                    $('#showDiscountlbl').text("0");
                    //swal(data.Resp_Message, '', 'error');
                }
            },
        });
    } else {
        $('#VolumeDiscountval').val("0");
        $('#showDiscountlbl').text("0");
    }
};

var iserror = false;
function ValidateVendorCountryCode(cb) {

    var VendorCode = $("#Vendorcode").val();
    var consigneecountrycode = $('#consigneecountrycode').val();

    if ($("#FORWARDING_SERVICABLE_COUNTRY").val() == "true" && VendorCode != "" && consigneecountrycode != "") {
        $.ajax({
            url: "/ShipEntry/ValidateVendorCountryCode",
            type: "GET",
            data: { "VendorCode": VendorCode, "consigneecountrycode": consigneecountrycode },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.Resp_Code == "0") {
                    iserror = false;
                    ValidateVendorCountryCode1 = true;
                }
                else {
                    toastr.error(data.Resp_Message);
                    iserror = true;
                    ValidateVendorCountryCode1 = false;
                }

                cb(iserror);
            },
            error: function (xhr, textStatus, errorThrown) {
                ValidateVendorCountryCode1 = false; iserror = true;
                cb(iserror);
            }
        });
    }
};


//190201
function DeleteKyc(obj) {
    var awbNo = $("#txtAWBNo").val() || "";

    /*while delete KYC awbno capturing as empty and cauing issue to bindKyc data.*/
    awbNo = (awbNo == "") ? $("#hdnAwbNo").val() : awbNo;

    //var type = document.querySelector('input[name="rdType"]:checked').value;
    var radioType = "";
    var SearchType = "A";
    var CCode = $(obj).closest('tr').find('.Code').html();
    var filename = $(obj).closest('tr').find('.filename').html();
    var DeleteTargetUrl = "/ShipEntry/DeleteKyc";
    swal({
        title: "Do you want to delete this record ?",
        type: "warning",
        showCancelButton: true,
        confirmButtonClass: "btn-danger",
        confirmButtonText: "Yes",
        cancelButtonText: "No",
        closeOnConfirm: false,
        closeOnCancel: true
    },
        function (isConfirm) {
            if (isConfirm) {
                $.ajax({
                    type: "POST",
                    url: DeleteTargetUrl,
                    contentType: "application/json; charset=utf-8",
                    dataType: "Json",
                    data: JSON.stringify({ Id: CCode, filename: filename, IsUpdateMode: false }),
                    success: function (data) {

                        swal({ title: data, text: '', type: "success" },
                            function () {
                                kycarr = kycarr.filter(item => item.ID != CCode);
                                BindKyc(awbNo, radioType, SearchType);
                            });
                    }
                });
            }
            else {
                swal("Cancelled", '', 'error');
            }

        });
}



function FillPerformaDescValue() {
    if ($('#BUISNESS_TYPE_FILTER').val() != "TRUE") {
        var csbtype = $('#csbtypes').val() || "";
        $.ajax({
            url: "/ShipEntry/FillPerformaDescValue",
            type: "POST",
            data: JSON.stringify({ csbtype: csbtype }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            async: false,
            success: function (data) {

                if (data.performadesclist.length > 0) {
                    $('#GiftNew').empty();
                    $.each(data.performadesclist, function (index, item) {
                        $('#GiftNew').append($('<option>', {
                            value: item.Text,
                            text: item.Value
                        }));
                    });

                    var gift = $('#Gift').val() || "";
                    if (gift != "") {
                        $('#GiftNew').val(gift);
                    }

                }

            },
        });
    } 
}

function FillSPECIALSERVICE_DROPDOWN(apiname) {
    
    if (apiname != "")
    {
        var type = "";
        switch (apiname.toUpperCase()) {
            case "FEDEX":
            case "FEDEX_REST":
                type = "SIGNATURE OPTION"; 
                break;
            case "UPS":
            case "UPSAUTH":
                type = "DELIVERY CONFIRMATION"; 
                break;
        }
        if (type != "") {
            $.ajax({
                url: "/ShipEntry/FillSPECIALSERVICE_DROPDOWN",
                type: "POST",
                data: JSON.stringify({ type: type, apiname: apiname }),
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                async: false,
                success: function (data) {

                    if (data.specialserviceList.length > 0) {
                        if (apiname.toUpperCase() == "FEDEX" || apiname.toUpperCase() == "FEDEX_REST") {
                            $('#divSignatureOption').show();
                            $('#SignatureOption').empty();
                            $.each(data.specialserviceList, function (index, item) {
                                $('#SignatureOption').append($('<option>', {
                                    value: item.Value,
                                    text: item.Text
                                }));
                            });
                            if ($('#SignatureOptionValue').val() != "") {
                                $('#SignatureOption').val($('#SignatureOptionValue').val())
                            }
                        }
                        else if (apiname.toUpperCase() == "UPS" || apiname.toUpperCase() == "UPSAUTH") {
                            $('#DelvCfrm').empty();
                            $.each(data.specialserviceList, function (index, item) {
                                $('#DelvCfrm').append($('<option>', {
                                    value: item.Value,
                                    text: item.Text
                                }));
                            });
                            if ($('#DelvCfrmValue').val() != "") {
                                $('#DelvCfrm').val($('#DelvCfrmValue').val())
                            }
                        }

                    }
                    else {
                        $('#divSignatureOption').hide();
                    }

                },
            });
        }
    }
}


$('#HAL_companyName').autocomplete({
    source: function (request, response) {
        $.ajax({
            url: "/AutoComplete/GetHAL",
            type: "GET",
            data: { prefix: request.term },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {

                if (data != "No matching found..!") {
                    response($.map(data, function (item) {
                        return { value: item };
                    }));
                }
            }
        });
        return false;
    },
    minLength: 1,
    autoFocus: true,//autofocus 15/3/19
    select: function (event, ui) {
        $("#HAL_companyName").val(ui.item.value);
    }
});

$('#HAL_companyName').on("autocompleteclose", function (event, ui) {
    var HAL_companyName = $('#HAL_companyName').val();
    if (HAL_companyName != null && HAL_companyName != "") {
        var arr = [];
        arr = HAL_companyName.split('|');

        if (arr.length > 0) {
            $('#HAL_companyName').val(arr[0]);
            $('#HAL_Srno').val(arr[1]);
            HALDetails();
        }

    }
});

// XL-718
function HALDetails() {
    var HAL_Srno = $('#HAL_Srno').val();
    if (HAL_Srno != "" && HAL_Srno != null) {
        $.ajax({
            url: "/ShipEntry/GetHALDetails",
            type: "GET",
            data: { "HALCode": HAL_Srno },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.HAL_Srno != null && data.HAL_Srno != "") {
                    $("#HAL_Srno").val(data.HAL_Srno);
                    $("#HAL_companyName").val(data.HAL_companyName);
                    $("#HAL_personName").val(data.HAL_personName);
                    $("#HAL_countryCode").val(data.HAL_countryCode);
                    $("#HAL_countryName").val(data.HAL_countryName);
                    $("#HAL_address1").val(data.HAL_address1);
                    $("#HAL_stateOrProvinceCode").val(data.HAL_stateOrProvinceCode);
                    $("#HAL_city").val(data.HAL_city);
                    $("#HAL_postalCode").val(data.HAL_postalCode);
                    $("#HAL_phoneNumber").val(data.HAL_phoneNumber);
                    $("#HAL_locationType").val(data.HAL_locationType);
                    $("#HAL_emailAddress").val(data.HAL_emailAddress);
                    $("#HAL_locationId").val(data.HAL_locationId);
                }
                else {
                    swal('HAL Company is not valid..!', '', 'error');
                }
            }
        });
        return false;
    }
}

//EPSNEW
$("#dLabel").on("click", function () {
    if ($.fn.DataTable.isDataTable('#tblChildAWB')) {
        var table = $('#tblChildAWB').DataTable();

        if (table.data().any()) {
            $("#tblChildAWB_filter").hide();
            $("#pnlChildAWB").modal();
        }
    }
});

function BindChildGrid(data) {
    $('#tblChildAWB').DataTable({
        data: data,
        'bDestroy': true,
        columns: [
            {
                'data': 'ChldAWB', 'className': 'Code', 'createdCell': function (td, cellData, rowData, row, col) {
                    $(td).attr('id', '  Srno');
                },
                'render': function (data, type, row) {
                    //return data === '' ? '&nbsp;' : data
                    return (
                        "<a href='/ShipEntry/Edit_shipEntry?AWBNo=" +
                        row.ChldAWB +
                        "' class='text-success' target='_blank'>" +
                        row.ChldAWB +
                        "</a>   <span class='text-dark'>" + row.CustName + "  </span>" 
                    );
                }
            },
            {
                'data': 'PCs', 'createdCell': function (td, cellData, rowData, row, col) {
                    $(td).attr('id', 'PCs  ');
                },
                'render': function (data, type, row) {
                    return data === '' ? '&nbsp;' : data
                }
            },
            {
                'data': 'Weight', 'createdCell': function (td, cellData, rowData, row, col) {
                    $(td).attr('id', '  Weight ');
                },
                'render': function (data, type, row) {
                    return data === '' ? '&nbsp;' : data
                }
            },
            {
                'data': 'Type', 'createdCell': function (td, cellData, rowData, row, col) {
                    $(td).attr('id', '  Type ');
                },
                'render': function (data, type, row) {
                    return data === '' ? '&nbsp;' : data
                }
            },
        ],
        "dom": "<'row'<'col-sm-6'B><'col-sm-10 customAppendClass'f>><'row'<'col-sm-12 padding-0 table-responsive'tr>><'row margin-top-10'<'col-sm-6 col-md-6 col-md-lg-6 col-xs-12'i><'col-sm-6 col-md-6 col-lg-6 col-xs-12 custom-pagination'p>>",
        "columnDefs": [{ "orderable": false, "targets": [-1, 0, 1, 2] },
        { "searchable": false, "targets": 0 }],
        "order": false,
        "pagingType": "full_numbers",
        "language": {
            "paginate": {
                "next": ">",
                "previous": "<",
                "first": "<<",
                "last": ">>"
            },
            "sLengthMenu": '<label class="btn btn-sm btn-primary" style="padding-bottom:4px !important; top:-1px !important; border-radius: 0px;color:white ! important;">Items</label>' + "_MENU_" + '</div>',
        },
        "buttons": [
            {
                extend: 'excelHtml5',
                exportOptions: {
                    columns: [0, 1, 2, 3]
                }
            },
            {
                extend: 'csvHtml5',
                exportOptions: {
                    columns: [0, 1, 2, 3]
                }
            },
            {
                extend: 'pdfHtml5',
                exportOptions: {
                    columns: [0, 1, 2, 3]
                }
            },
            {
                extend: 'print',
                exportOptions: {
                    columns: [0, 1, 2, 3]
                }
            }
        ],
        initComplete: function () {
            var $buttons = $('.dt-buttons').hide();
            $('li a').on('click', function (e) {
                var btnClass = $(this).parent().attr('id') ? '.buttons-' + $(this).parent().attr('id') : null;
                if (btnClass) $buttons.find(btnClass).click();
            })
        }
    });
}


function showdlabel(awbno) {
    var awbno = $("#txtAWBNo").val();
    if (awbno != "" && typeof $("#SPLITAWB").val() !== "undefined" &&
        ($("#SPLITAWB").val() || "").toUpperCase() === "TRUE") {
        $.ajax({
            url: "/ShipEntry/GetChildDetails",
            type: "POST",
            data: JSON.stringify({ awbno: awbno }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                //console.log(data);
                if (data.lsc == null||(data.lsc!=null && data.lsc.length == 0)) {
                    $("#dLabel").hide();
                    $("#ChildTotalPieces").val("0");
                }
                else {
                    BindChildGrid(data.lsc);
                    $("#ChildTotalPieces").val(data.ChildTotalPieces || "0");
                    $("#dLabel").show();
                }
            }
        })
    }
    else {
        $("#dLabel").hide();
    }

}



//196809
var EWayBills = [];
var ewaybillSrNo = 0;
function Addewaybill(obj) {
    if (obj == 13) {

        var srno = 0;
        var validate = validateForm(["#txtEAWBNo"]);
        if (validate) {
            var eAWBNo = $("#txtEAWBNo").val();
            for (var i = 0; i < EWayBills.length; i++) {
                if (EWayBills[i].eAWBNo == eAWBNo) {
                    EWayBills.splice(i, 1);
                    break;
                }
            }

            ++ewaybillSrNo;

            EWayBills.push({
                srno: ewaybillSrNo,
                eAWBNo: $("#txtEAWBNo").val(),
                eAWBDate: $("#txtEAWBDate").val(),
                eAWBExDate: $("#txtEAWBExpDate").val(),
                InvoiceNo: $("#txtcustInvoiceNo").val(),
                InvoiceDate: $("#txtcustInvoiceDate").val(),
                InvoiceValue: $("#custInvoiceValue").val() || "0",
                EwbChildAWB: $("#EwbChildAWB").val() || "",
            });
            EWayBillDetail(EWayBills,"A");
            $('#txtEAWBNo').prop("disabled", false);
            $('#btnupdateewaybill').hide();
            $('#btnewaybill').show();
        }
    }
}

function EawbBillChildValidation(obj) {
    if ($("#EwbChildAWB").val() != "") {
        if (obj == 13 || obj == 9) {
            $.ajax({
                url: "/ShipEntry/EawbBillChildValidation",
                type: "POST",
                data: JSON.stringify({ AwbNO: $("#EwbChildAWB").val() }),
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                success: function (data) {
                    if (data != null && data.Resp_Code == "1") {
                        $("#EwbChildAWB").val("")
                        setTimeout(function () {
                            $("#EwbChildAWB").focus();
                        }, 10)
                        toastr.error(data.Resp_Message);
                        return false;
                    }
                    else {
                    }
                }
            })
        }

    }
    
}


function EWayBillDetail(EWayBills,type) {
    if (EWayBills.length > 0) {

        var strData = "";
        var ShipValue = 0;
        $.each(EWayBills, function (i, val) {
            //var srno = i + 1;
            strData += "<tr><td style='display:none;' class='ewaybillSrNo '>" + val.srno +
                "</td > <td class='tbleEwbChildAWB ' id='id EwbChildAWB'>" + val.EwbChildAWB +
                "</td><td class='tdeAWBNo ' id='id eAWBNo'>" + val.eAWBNo +
                "</td><td class='tbleAWBDate ' id='id eAWBDate'>" + val.eAWBDate +
                "</td > <td class='tbleAWBExDate ' id='id eAWBExDate'>" + val.eAWBExDate +
                "</td> <td class='tblInvoiceNo ' id='id InvoiceNo'>" + val.InvoiceNo +
                "</td> <td class='tblInvoiceDate ' id='id InvoiceDate'>" + val.InvoiceDate +
                "</td> <td class='tblInvoiceValue ' id='id InvoiceValue'>" + val.InvoiceValue +
                "</td> <td class='' id='Action'><a data-original-title='Edit' class='btn-transparent btn-xs EditClickEWayBills' data-placement='top' data-toggle='tooltip' title='Edit' id='btnEWayBillsEdit'>" +
                "<i class='far fa-pencil'></i></a>" +
                "<a href='#' class='btn-transparent btn-xs Removeewaybill warning-message' data-placement='top' data-toggle='tooltip' title='Delete' ><i class='far fa-trash'></i></a></td></tr > ";

            ShipValue += parseFloat(val.InvoiceValue);
        });

        $('#AwbewaybillDtl').html("");
        $('#AwbewaybillDtl').append(strData);

        if (type == "A") {
            $("#txtEAWBNo").val("");
            $("#txtEAWBDate").val("");
            $("#txtEAWBExpDate").val("");
            $("#txtcustInvoiceNo").val("");
            $("#txtcustInvoiceDate").val("");
            $("#custInvoiceValue").val("");
            $("#Temperature").val("");
            $("#Logger_No").val("");
            $("#EwbChildAWB").val("");
        }
        
        $("#txtShipment_Value").val(ShipValue);
    }
    else {
        EWayBills = [];
        $('#AwbewaybillDtl').html("");
    }
}
var eAWBNo = "";
$('#tblAwbewaybill tbody').on('click', '.EditClickEWayBills', function () {
    eAWBNo = $(this).closest('tr').find('.tdeAWBNo').html();
    var eAWBDate = $(this).closest('tr').find('.tbleAWBDate').html();
    var eAWBExDate = $(this).closest('tr').find('.tbleAWBExDate').html();
    var InvoiceNo = $(this).closest('tr').find('.tblInvoiceNo').html();
    var InvoiceDate = $(this).closest('tr').find('.tblInvoiceDate').html();
    var InvoiceValue = $(this).closest('tr').find('.tblInvoiceValue ').html();
    var EwbChildAWB = $(this).closest('tr').find('.tbleEwbChildAWB ').html();

    $('#txtEAWBNo').val(eAWBNo)
    $('#txtEAWBDate').val(eAWBDate)
    $('#txtEAWBExpDate').val(eAWBExDate)
    $('#txtcustInvoiceNo').val(InvoiceNo)
    $('#txtcustInvoiceDate').val(InvoiceDate)
    $('#custInvoiceValue').val(InvoiceValue)
    $('#EwbChildAWB').val(EwbChildAWB)
    $('#txtEAWBNo').prop("disabled", true);
    $('#btnupdateewaybill').show();
    $('#btnewaybill').hide();

});

$('#tblAwbewaybill tbody').on('click', '.Removeewaybill', function () {
    eAWBNo = $(this).closest('tr').find('.tdeAWBNo').html();
    var valid = false;
    swal({
        title: "Do you want to delete this record ?",
        type: "warning",
        showCancelButton: true,
        confirmButtonClass: "btn-danger",
        confirmButtonText: "Yes",
        cancelButtonText: "No",
        closeOnConfirm: false,
        closeOnCancel: true
    },
        function (isConfirm) {
            if (isConfirm) {
                for (var i = 0; i < EWayBills.length; i++) {
                    if (EWayBills[i].eAWBNo == eAWBNo) {
                        ewaybillSrNo--;
                        EWayBills.splice(i, 1);
                        break;
                    }

                }
                EWayBillDetail(EWayBills);
                swal("Deleted!", "Record has been deleted successfully!", "success");
            }
        });
});

function FillBuisnessFilterWiseDropdown()
{
    if ($('#BUISNESS_TYPE_FILTER').val() == "TRUE") {



        var BuisnessType = $('#Buisness_Type').val();
        if (BuisnessType != "") {
            $('#PerformaBuyerDetDiv').show();
            if (BuisnessType == "C2C") {
                $('#PerformaBuyerDetDiv').hide(); 

                var option = $("#Format option").filter(function () {
                    return $(this).val().indexOf("C2C.rpt") !== -1;
                });

                if (option.length > 0) {
                    $("#Format").val("C2C.rpt");
                }
            }
            else if (BuisnessType == "B2B") { 

                var option = $("#Format option").filter(function () {
                    return $(this).val().indexOf("B2B.rpt") !== -1;
                });

                if (option.length > 0) {
                    $("#Format").val("B2B.rpt");
                }
            }
            else if (BuisnessType == "B2C") { 

                var option = $("#Format option").filter(function () {
                    return $(this).val().indexOf("B2C.rpt") !== -1;
                });

                if (option.length > 0) {
                    $("#Format").val("B2C.rpt");
                }
            }

            $.ajax({
                url: "/ShipEntry/FillBuisnessFilterWiseDropdown",
                type: "POST",
                data: JSON.stringify({ BuisnessType: BuisnessType }),
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                async: false,
                success: function (data) {
                    if (data.GetDocumentType!=null && data.GetDocumentType.length > 1) {
                        $('#ShipDocType').empty();
                        $.each(data.GetDocumentType, function (index, item) {
                            $('#ShipDocType').append($('<option>', {
                                value: item.doc_type,
                                text: item.doc_type
                            }));
                        });

                        if ($('#ShipDocType_B').val() != "") {
                            $('#ShipDocType').val($('#ShipDocType_B').val())
                        }

                        //$('#rdType').empty();
                        //$.each(data.GetDocumentType, function (index, item) {
                        //    $('#rdType').append($('<option>', {
                        //        value: item.doc_type,
                        //        text: item.doc_type
                        //    }));
                        //});


                        //$('#ConsDocType').empty();
                        //$.each(data.GetDocumentType, function (index, item) {
                        //    $('#ConsDocType').append($('<option>', {
                        //        value: item.doc_type,
                        //        text: item.doc_type
                        //    }));
                        //});

                        //if ($('#ConsDocType_B').val() != "") {
                        //    $('#ConsDocType').val($('#ConsDocType_B').val())
                        //}
                    }
                    else {
                        $('#ShipDocType').empty();
                        $('#ShipDocType').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));

                        $('#rdType').empty();
                        $('#rdType').append($('<option>', {
                            value: "",
                            text: "Select"
                        })); 
                    }

                    if (data.GetCsbType!=null && data.GetCsbType.length > 1) {
                        $('#csbtypes').empty();
                        $.each(data.GetCsbType, function (index, item) {
                            $('#csbtypes').append($('<option>', {
                                value: item.Value,
                                text: item.Text
                            }));
                        });

                        if ($('#CSB_Type_B').val() != "") {
                            $('#csbtypes').val($('#CSB_Type_B').val())
                        }
                    }
                    else {
                        $('#csbtypes').empty();
                        $('#csbtypes').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }


                    if (data.GetTermsOfInvoice != null && data.GetTermsOfInvoice.length > 0) {
                        $('#Terms').empty();
                        $.each(data.GetTermsOfInvoice, function (index, item) {
                            $('#Terms').append($('<option>', {
                                value: item.Value,
                                text: item.Text
                            }));
                        });

                        if ($('#termsinvoice').val() != "") {
                            $('#Terms').val($('#termsinvoice').val())
                        }
                    } else {
                        $('#Terms').empty();
                        $('#Terms').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }

                    if (data.GetGiftMast != null && data.GetGiftMast.length > 0) {
                        $('#GiftNew').empty();
                        $.each(data.GetGiftMast, function (index, item) {
                            $('#GiftNew').append($('<option>', {
                                value: item.Gift_Description,
                                text: item.Gift_Description
                            }));
                        });

                        if ($('#Gift_Description').val() != "") {
                            $('#GiftNew').val($('#Gift_Description').val())
                        }
                    } else {
                        $('#GiftNew').empty();
                        $('#GiftNew').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }


                },
            });
        }
        else {
            $('#PerformaBuyerDetDiv').show();
            $.ajax({
                url: "/ShipEntry/FillDefaultDropdown",
                type: "POST",
                data: "",
                dataType: "json",
                contentType: "application/json;charset=utf-8",
                async: false,
                success: function (data) {
                    if (data.GetDocumentType != null && data.GetDocumentType.length > 1) {
                        $('#ShipDocType').empty();
                        $.each(data.GetDocumentType, function (index, item) {
                            $('#ShipDocType').append($('<option>', {
                                value: item.doc_type,
                                text: item.doc_type
                            }));
                        });

                        if ($('#ShipDocType_B').val() != "") {
                            $('#ShipDocType').val($('#ShipDocType_B').val())
                        }

                        //$('#rdType').empty();
                        //$.each(data.GetDocumentType, function (index, item) {
                        //    $('#rdType').append($('<option>', {
                        //        value: item.doc_type,
                        //        text: item.doc_type
                        //    }));
                        //});


                        //$('#ConsDocType').empty();
                        //$.each(data.GetDocumentType, function (index, item) {
                        //    $('#ConsDocType').append($('<option>', {
                        //        value: item.doc_type,
                        //        text: item.doc_type
                        //    }));
                        //});

                        //if ($('#ConsDocType_B').val() != "") {
                        //    $('#ConsDocType').val($('#ConsDocType_B').val())
                        //}
                    }
                    else {
                        $('#ShipDocType').empty();
                        $('#ShipDocType').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));

                        $('#rdType').empty();
                        $('#rdType').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }

                    if (data.GetCsbType != null && data.GetCsbType.length > 1) {
                        $('#csbtypes').empty();
                        $.each(data.GetCsbType, function (index, item) {
                            $('#csbtypes').append($('<option>', {
                                value: item.Value,
                                text: item.Text
                            }));
                        });

                        if ($('#CSB_Type_B').val() != "") {
                            $('#csbtypes').val($('#CSB_Type_B').val())
                        }
                    }
                    else {
                        $('#csbtypes').empty();
                        $('#csbtypes').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }


                    if (data.GetTermsOfInvoice != null && data.GetTermsOfInvoice.length > 0) {
                        $('#Terms').empty();
                        $.each(data.GetTermsOfInvoice, function (index, item) {
                            $('#Terms').append($('<option>', {
                                value: item.Value,
                                text: item.Text
                            }));
                        });

                        if ($('#termsinvoice').val() != "") {
                            $('#Terms').val($('#termsinvoice').val())
                        }
                    } else {
                        $('#Terms').empty();
                        $('#Terms').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }

                    if (data.GetGiftMast != null && data.GetGiftMast.length > 0) {
                        $('#GiftNew').empty();
                        $.each(data.GetGiftMast, function (index, item) {
                            $('#GiftNew').append($('<option>', {
                                value: item.Gift_Description,
                                text: item.Gift_Description
                            }));
                        });

                        if ($('#Gift_Description').val() != "") {
                            $('#GiftNew').val($('#Gift_Description').val())
                        }
                    } else {
                        $('#GiftNew').empty();
                        $('#GiftNew').append($('<option>', {
                            value: "",
                            text: "Select"
                        }));
                    }
                },
            });
        }
    }
    

}

function ValidateHSNCode(obj)
{
    var BuisnessType = $('#Buisness_Type').val();
    var HSCode = $('#HSCode').val();
    if ((obj == 9 || obj == 13 )&& BuisnessType == "C2C" && HSCode != "" && $('#BUISNESS_TYPE_FILTER').val() == "TRUE") {
        $.ajax({
            url: "/ShipEntry/ValidateHSNCode",
            type: "POST",
            data: JSON.stringify({ BuisnessType: BuisnessType, HSNCode: HSCode }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            async: false,
            success: function (data) {
                if (data.Resp_Code == "1") {
                    $('#HSCode').val("")
                    toastr.error(data.Resp_Message);
                    return false;
                }
            },
        });
    }
}

var Bulkiserror = false;
function ValidateBulkHSNCode(cb) {
    Bulkiserror = false; 
    var objshipEntry = new Object(); 
    objshipEntry.lstPerforma = Invoice;
    var BuisnessType = $('#Buisness_Type').val();

    var shipEntrydata = JSON.stringify(objshipEntry);
    if ($('#BUISNESS_TYPE_FILTER').val() == "TRUE" && BuisnessType == "C2C") {
        $.ajax({
            url: "/ShipEntry/ValidateBulkHSNCode",
            type: "POST",
            data: JSON.stringify({ shipEntrydata: shipEntrydata }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.Resp_Code == "0") {
                    Bulkiserror = false; 
                }
                else {
                    toastr.error(data.Resp_Message);
                    Bulkiserror = true; 
                }

                cb(Bulkiserror);
            },
            error: function (xhr, textStatus, errorThrown) {  Bulkiserror = true;
                cb(Bulkiserror);
            }
        });
    }
};

var Manufactureiserror = false;
function ValidateBulkManufactureCode(cb) {
    Manufactureiserror = false;
    var objshipEntry = new Object();
    objshipEntry.lstPerforma = Invoice; 

    var shipEntrydata = JSON.stringify(objshipEntry);
    if ($('#BUISNESS_TYPE_FILTER').val() == "TRUE") {
        $.ajax({
            url: "/ShipEntry/ValidateBulkManufactureCode",
            type: "POST",
            data: JSON.stringify({ shipEntrydata: shipEntrydata }),
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                if (data.Resp_Code == "0") {
                    Manufactureiserror = false;
                }
                else {
                    toastr.error(data.Resp_Message);
                    Manufactureiserror = true;
                }

                cb(Manufactureiserror);
            },
            error: function (xhr, textStatus, errorThrown) {
                Bulkiserror = true;
                cb(Manufactureiserror);
            }
        });
    }
};

var SelectedInvoiceChecked = false;
function ShowSelectedInvoice() {
    if ($("#ddlDN").val().toUpperCase() != "SPX") {
        $("#Selfinvoice").prop("checked", false);
        toastr.error("Performa invoice can upload only for non dox..!!");
        return false;
    }
    if ($("#Selfinvoice").prop("checked")) {
        if (Invoice.length > 0) {
            SelectedInvoiceChecked = false;
            $("#divSelectedInvoice").hide();
            $("#Selfinvoice").prop("checked", false);
            toastr.error("Performa is already added..!!");
        }
        else {
            SelectedInvoiceChecked = true;
            $("#divSelectedInvoice").show();
        }
    }
    else {
        SelectedInvoiceChecked = false;
        $("#divSelectedInvoice").hide();
    } 
}


function UploadSelectedInvoice() {
    var type = "K";
    if ($("#txtAWBNo").val() == '' && $('#hdnAwbNo').val() == '')
        $('#hdnAwbNo').val(generateString(8).trim());
    else
        if ($('#hdnAwbNo').val() == '')
            $('#hdnAwbNo').val($("#txtAWBNo").val());

    var SearchType = "A"; 
     
    var awbno = "";
    if ($("#Kyctbl tbody tr").length > 0 && $("#Kyctbl tbody tr td").html() != "No data available in table") {
        awbno = $("#Kyctbl tbody tr").find('.randomawb').html();
    }
    else {
        awbno = $("#hdnAwbNo").val();
    } 
    var customerName = $("#custName").val();
    var Shippername = $("#shipname").val();
    var ConsigneeName = $("#consigname").val();
    var fileinput = $("#SelectedInvociefile").get(0).files;
    if (type == "") {
        swal("please select type", '', 'error');
        return false;
    }
    if (fileinput.length == 0 || type == "") {
        swal('Please select file type and file for upload')
    }
    else {
        var formdata = new FormData();
        for (var i = 0; i < fileinput.length; i++) {
            formdata.append(fileinput[i].name, fileinput[i]);
        }
        formdata.append("DocType", type);
        formdata.append("AwbNo", awbno);
        formdata.append("customerName", customerName);
        formdata.append("shipperName", Shippername);
        formdata.append("ConsigneeName", ConsigneeName);
        $.ajax({
            url: '/ShipEntry/UploadKyc',
            type: 'POST',
            data: formdata,
            async: false,
            dataType: 'json',
            processData: false,
            contentType: false,
            success: function (data) {
                if (data.error != "") {
                    swal(data.error, '', 'error');
                    return false;
                }
                if (data.result != "") {
                    BindKyc(awbno, "", SearchType);
                    $("#SelectedInvociefile").val(''); 
                    toastr.success(data.result); 
                }
                
            }
        });
    }
}
var visible = false;

function initMask() {
    $('.auto-mask').each(function () {
        $(this).attr('data-value', $(this).val()); // store original
        $(this).val('**********'); // mask initially
    });
    visible = true;
}
function toggleMask() {
    $('.auto-mask').each(function () {
        if (visible) {
            $(this).val($(this).attr('data-value')); // show original
        } else {
            $(this).val('**********'); // mask
        }
    });
    toggleGST();
    visible = !visible;
}
function initGSTMask() {
    var el = $('#CongGSTNo');

    var val = el.val();

    if (!val) return;

    // store original GST
    el.attr('data-gst', val);

    // apply GST mask
    el.val(maskGST(val));
}
function toggleGST() {
    var el = $('#CongGSTNo');

    var original = el.attr('data-gst');
    if (!original) return;

    if (visible) {
        // UNMASK GST
        el.val(original);
    } else {
        // MASK GST
        el.val(maskGST(original));
    }
}
function maskGST(value) {
    if (!value) return '';

    return '*'.repeat(value.length - 4) + value.slice(-4);
}
$("#DestinationContent").autocomplete({
    minLength: 1,
    source: function (request, response) {
        var term = request.term;

        // substring of new string (only when a comma is in string)
        if (term.indexOf(", ") > 0) {
            var index = term.lastIndexOf(", ");
            term = term.substring(index + 2);
        }
        $.ajax({
            url: "/AutoComplete/GetContent",
            type: "GET",
            data: { prefix: term, ContextKey: contextkey },
            dataType: "json",
            contentType: "application/json;charset=utf-8",
            success: function (data) {
                response(
                    $.map(data, function (item) {
                        return { value: item.split("|")[0] };
                    })
                );
            }
        });
    },
    focus: function () {
        return false;
    },
    select: function (event, ui) {
        var terms = split(this.value);
        terms.pop();
        terms.push(ui.item.value);
        terms.push("");
        this.value = terms.join(", ");
        return false;
    }
});