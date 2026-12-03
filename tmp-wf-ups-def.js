function UPSAddressValidation() {
            let destCode = $("#hdnConsigdestCode").val() || "";
            let CheckAPIName = $("#hdnapi_name").val() || "";
            if (CheckAPIName.toLowerCase() == "ups" && destCode.toLowerCase() == "us") {
                $.ajax({
                    url: "/Service3/GetAddressValidation",
                    type: "POST",
                    data: JSON.stringify({ pincode: $('#consigpin').val() || "", city: $("#consigadd3").val() || "", state: $("#consigadd4").val() || "" }),
                    dataType: "json",
                    contentType: "application/json;charset=utf-8",
                    beforeSend: function () {
                        $("#loading").show();
                    },
                    success: function (data) {
                        //console.log('GetAddressValidation', data);
                        if (data != null) {
                            $("#PinCards").html('');
                            let msg = data.Resp_Message || "";
                            if (data.Resp_Code == 2 && data.Pins.length > 0) {
                                //msg = "Kindly select below suggestions for pincode details.";
                                $("#PincodeErrMsg").html(msg);
                                var str = "";

                                data.Pins.map(function (obj) {
                                    str += `<div class='col-lg-6 col-md-6 col-sm-12 col-xs-12 form-elm'>
                                                        <div class='Pindetail' onclick='mapPinDetails(this)'>
                                                            <span data-val='${obj.code}'>Pincode : ${obj.code}</span>
                                                            <span data-val='${obj.rname}'>City : ${obj.rname}</span>
                                                            <span data-val='${obj.state_code}'>State : ${obj.state_code}</span>
                                                        </div>
                                                    </div>`;
                                });

                                $("#PinCards").append(str);
                                $("#CloseSectionBtn").show();
                                $("#consigpin").focus();
                            }
                            else if (data.Resp_Code == 1) {
                                $("#PincodeErrMsg").html(msg);
                                $("#CloseSectionBtn").hide();
                            }

                            if (msg != "")
                                $("#PinDiv").show();
                            else
                                $("#PinDiv").hide();
                        }
                        else
                            $("#PinDiv").hide();
                    },
                    complete: function () {
                        $("#loading").hide();
                    }
                });
            }
        }

        $('#consigflight').autocomplete({
            source: function (request, response) {
                $.ajax({
                    url: "/AutoComplete/GetConsigneeFlight",
                    type: "GET",
                    data: { prefix: request.term, ContextKey: contextkey },
                    dataType: "json",
                    contentType: "application/json;charset=utf-8",
                    success: function (data) {
                        response($.map(data, function (item) {
                            return { value: item };
                        }));
                    }
                });
                return false;
            },
            minLength: 1
            //,
            //autoFocus: true,
            //focus: function (event, ui) {
            //    this.value = ui.item.value;
            //}
        });

        $('#consigflight').on("autocompleteclose", function (event, ui) {
            var flightcode = $('#consigflight').val();
            if (flightcode != "" && flightcode != null) {
                var arr = [];
                arr = flightcode.split('|');
                if (arr.length > 1) {
                    $('#consigflightcode').val(arr[0]);
                    $('#consigflight').val(arr[1]);
                }
                else {
                    $.ajax({
                        url: "/Service3/getFlightValidate",
                        type: "POST",
                        data: JSON.stringify({ flightCode: flightcode }),
                        dataType: "json",
                        contentType: "application/json;charset=utf-8",
                        success: function (data) {
                            if (data.Flight_Code != null && data.Flight_Code != "")
                                $("#consigflight").val(data.Flight_Code);
                            else
                                sw