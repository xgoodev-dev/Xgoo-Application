$(document).ready(function () {
    getData();
    $("#ShipURLDtl").show();
    $("#TrackURLDtl").show();
    $(".acc__description").hide();
    $(".divcopy").hide();
    $('.APItable').hide();
    $("#ShipMainMenu").addClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#ShipingAPIInternational").addClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $("#tracking_Table").hide();
    $(".submnu").removeClass('tablemenu');
    getTable();
});


var apidata = [];

function binddata(value) {
    if (value == "ship") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/Awbentry');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.CreateshipmentRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.CreateshipmentResponse, null, 4);
    }
    else if (value == "shipdom") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/Awbentry');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.CreateshipmentRequestDomestic, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.CreateshipmentResponseDomestic, null, 4);
    }
    else if (value == "shipImport") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/Awbentry');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.CreateshipmentRequestImport, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.CreateshipmentResponseImport, null, 4);
    }
    else if (value == "WEBHOOK") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = '/Webhook/CreateData';
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.WebHookRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.WebHookResponse, null, 4);
    }
    else if (value == "CancelAPI") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/CancelAWB');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.CancelAPIRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.CancelAPIResponse, null, 4);
    }
    else if (value == "PrintAWB") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/printawb');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.printawbAPIRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.printawbAPIResponse, null, 4);
    }
    else if (value == "Login") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Registration/Login');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.LoginRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.LoginResponse, null, 4);
    }
    else if (value == "Destination") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/AutoText/GetDestination');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.GetDestinationRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.GetDestinationResponse, null, 4);
    }
    else if (value == "Performa") {
        var URl0 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl0.replace('/APIDoc/APIDoc', '/api/v1/Awbentry/UpdatePerforma');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.PerformaAPIRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.PerformaAPIResponse, null, 4);
    }
    else {
        var URl1 = window.location.href;
        document.getElementById("ShipURLDtl").innerHTML = URl1.replace('/APIDoc/APIDoc', '/api/v1/Tracking/Tracking');
        document.getElementById("ShipRqstDtl").innerHTML = JSON.stringify(apidata.TrackingRequest, null, 4);
        document.getElementById("ShipRespDtl").innerHTML = JSON.stringify(apidata.TrackingResponse, null, 4);
    }
    $("#ShipRqst").trigger('click');
    
}

function getData() {
    $.ajax({
        url: "/APIDoc/GetData",
        type: "POST",
        dataType: "json",
        contentType: "application/json;charset=utf-8",
        success: function (data) {
            if (data != null && data != "") {
                if (data.Resp_Code == "0") {
                    var data = data.file;
                    console.log("data", data);
                   // var d1 = JSON.stringify(data);
                    var getdata = JSON.parse(data);
                    
                    apidata = getdata;
                    binddata("ship");  
                }
                return false;
            }
            else {
                toastr.options.progressBar = true;
                toastr.options.positionClass = 'toast-bottom-center';
                toastr.error(data.Resp_Message);
                return false;
            }
        }
    });
}

$("#ShipMainMenu").on("click", function () {
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipMainMenu").addClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").show();
    $("#tracking_Table").hide();
    binddata("ship");   
});
$("#TrackMainMenu").on("click", function () {
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipMainMenu").removeClass('li-name');
    $("#TrackMainMenu").addClass('li-name');
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").show();
    binddata("track");
});
$("#ShipingAPIInternational").on("click", function () {
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").addClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").show();
    $("#tracking_Table").hide();
    binddata("ship");
});
$("#ShipingAPIDomestic").on("click", function () {
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").addClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").show();
    $("#tracking_Table").hide();
    binddata("shipdom");
});
$("#ShipingAPIImport").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").addClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").show();
    $("#tracking_Table").hide();
    binddata("shipImport");
});
$("#WEBHOOK").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").addClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("WEBHOOK");
});
$("#CancelAPIMainMenu").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").addClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("CancelAPI");
});
$("#PrintAWBMainMenu").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").addClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("PrintAWB");
});
$("#LoginMainMenu").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-name');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").addClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("Login");
});
$("#DestinationMainMenu").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-n   ame');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").addClass('li-name');
    $("#PerformaMainMenu").removeClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("Destination");
});
$("#PerformaMainMenu").on("click", function () {
    //$("#fieldTrack").hide();
    //$("#fieldShip").show();
    $('.acc__description').hide();
    $('.divcopy').hide();
    $("#ShipingAPIInternational").removeClass('li-name');
    $("#ShipingAPIDomestic").removeClass('li-name');
    $("#ShipingAPIImport").removeClass('li-name');
    $("#TrackMainMenu").removeClass('li-name');
    $("#WEBHOOK").removeClass('li-name');
    $("#ShipMainMenu").removeClass('li-name');
    $("#CancelAPIMainMenu").removeClass('li-n   ame');
    $("#PrintAWBMainMenu").removeClass('li-name');
    $("#LoginMainMenu").removeClass('li-name');
    $("#DestinationMainMenu").removeClass('li-name');
    $("#PerformaMainMenu").addClass('li-name');
    $(".trackingTable").hide();
    $("#tracking_Table").hide();
    binddata("Performa");
});


function copy(obj) {
    
    var v = $(obj).closest('.submnu').find('.acc__description').text();
    var val = $("<textarea>").val(v).appendTo("body").select();
    document.execCommand("copy");
    val.remove();
    toastr.success("Copied..!!");
}

function opendesc(e) {
    
    if ($(e).siblings('.submnu').find('.acc__description').is(':hidden')) {
        $('.acc__description').hide();
        $('.divcopy').hide();
        $('.APItable').hide();
        $(".submnu").removeClass('tablemenu');
        $(e).siblings('.submnu').find('.acc__description').show(350, 'linear');
    }
    else {
        $(e).siblings('.submnu').find('.acc__description').hide(350, 'linear');
    }
    $(e).siblings('.submnu').find('.divcopy').fadeToggle();  
}

function ViewTable(e) {

    if ($(e).siblings('.submnu').find('.APItable').is(':hidden')) {
        $('.acc__description').hide();
        $('.divcopy').hide();
        $('.APItable').hide();
        $(".submnu").removeClass('tablemenu');
        $(e).siblings('.submnu').find('.APItable').show(350, 'linear');
        $(e).siblings('.submnu').addClass('tablemenu');
    }
    else {
        $(e).siblings('.submnu').find('.APItable').hide(350, 'linear');
        $(e).siblings('.submnu').removeClass('tablemenu');
    }
    //$(e).siblings('ul').find('.divcopy').fadeToggle();
}

function getTable() {
    var custcode = $("#SessionCustCode").val();
    $.ajax({
        type: "POST",
        url: "/APIDoc/GetTable",
        contentType: "application/json; charset=utf-8",
        dataType: "Json",
        data: JSON.stringify({ custcode }),
        success: function (data) {
            if (data != null && data != "") {

                    if (data.length > 0) {
                    for (i = 0; i < data.length; i++) {
                        var d = [];
                        data1 = data[i].map(v => ({ ...v }));
                        var col = [];
                        if (data[i] != 0) {
                            $.each(data1[0], function (key, value) {
                                var itemval = {};
                                itemval.data = key;
                                itemval.title = key;
                                col.push(itemval);
                            });
                            d[i] = data1;
                        }
                        else
                            d[i] = [];
                        d[i].splice(0, 1);
                        if (i == 0) {                                 
                            $('#APItable1').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[0],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                bAutoWidth:false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }],
                                initComplete: function () {
                                    $("#APItable1 tr td:nth-child(1)").each(function (i, el) {
                                        if ($(el).text() == "Dimensions" || $(el).text() == "Performa" ) {
                                            $(el).parent().addClass('highlightRow')
                                        }
                                    })
                                }
                            });
                        }
                        else if (i == 1) {
                            $('#APItable2').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[1],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 2) {
                            $('#APItable3').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[2],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 3) {
                            $('#APItable4').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[3],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 4) {
                            $('#APItable5').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[4],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 5) {
                            $('#APItable6').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[5],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 6) {
                            $('#APItable7').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[6],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 7) {
                            $('#APItable8').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[7],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 8) {
                            $('#APItable9').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[8],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 9) {
                            $('#APItable10').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[9],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                        else if (i == 10) {
                            $('#APItable11').DataTable({
                                'bProcessing': false,
                                'bScrollInfinite': false,
                                'bScrollCollapse': false,
                                'bAutoWidth': false,
                                "ordering": false,
                                "paging": false,
                                "searching": false,
                                "bDestroy": true,
                                "bInfo": false,
                                buttons: true,
                                data: d[10],
                                columns: col,
                                scrollCollapse: true,
                                paging: false,
                                "dom": "<'row col-sm-12 col-md-12 col-lg-12 top'<'col-sm-6 col-md-6 col-lg-6'p><'col-sm-6 col-md-3 col-lg-3'f><'col-sm-6 col-md-3 col-lg-3'i>>",
                                "buttons": [{ extend: 'excelHtml5' }]
                            });
                        }
                    }
                }
            //}
            //return false;
            }
            else {
                toastr.options.progressBar = true;
                toastr.options.positionClass = 'toast-bottom-center';
                toastr.error(data.Resp_Message);
                return false;
            }
        }
    });
}


