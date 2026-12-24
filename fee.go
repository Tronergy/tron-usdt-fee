// Package tronusdtfee estimates the TRON fee of a USDT (TRC-20) transfer before you sign it.
//
// It simulates the exact transfer on a TRON node, subtracts the energy the sender
// already has, and compares burning TRX with renting energy. It needs no API key,
// signs nothing and sends nothing.
package tronusdtfee

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	// DefaultNode is the TRON node used when Options.Node is empty.
	DefaultNode = "https://tron-rpc.publicnode.com"
	// DefaultPriceAPI is the energy rental price used when Options.PriceAPI is empty.
	DefaultPriceAPI = "https://apiv2.tronergy.io/api/relayer_tron/public/rate"

	usdtContract      = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
	exampleSender     = "TNXoiAJ3dct8Fjg4M9fkLFh9S2v9TXc32G"
	alphabet          = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"
	transferBandwidth = 345
	smallestRental    = 32_000
)

// Advice says which way to pay for the energy costs least.
type Advice string

const (
	EnoughEnergy Advice = "ENOUGH_ENERGY" // the sender needs no more energy
	Rent         Advice = "RENT"          // renting costs less than burning TRX
	Burn         Advice = "BURN"          // burning TRX costs the same or less
	NoPrice      Advice = "NO_PRICE"      // the rental price could not be read
)

// Options describes the transfer. Only To is required.
type Options struct {
	To       string // recipient address, starts with T
	From     string // sender address, to subtract its own energy and bandwidth
	Amount   string // USDT, for example "12.5"; default "1"
	Node     string // default DefaultNode
	PriceAPI string // default DefaultPriceAPI
}

// Fee is the cost of one transfer. 1 TRX is 1,000,000 sun.
type Fee struct {
	Recipient          string  `json:"recipient"`
	Sender             *string `json:"sender"` // nil when no sender was given
	Amount             string  `json:"amount"`
	RecipientHoldsUSDT bool    `json:"recipientHoldsUsdt"`
	EnergyNeeded       int64   `json:"energyNeeded"`
	EnergyAvailable    *int64  `json:"energyAvailable"` // nil when no sender was given
	EnergyMissing      int64   `json:"energyMissing"`
	BurnSun            int64   `json:"burnSun"`
	BandwidthSun       int64   `json:"bandwidthSun"`
	FeeLimitSun        int64   `json:"feeLimitSun"` // 30 TRX, or all energy plus 10% if that is more
	RentSun            *int64  `json:"rentSun"`     // nil when there is no price
	RentBilledEnergy   *int64  `json:"rentBilledEnergy"`
	RentQuotedAt       *string `json:"rentQuotedAt"`
	Advice             Advice  `json:"advice"`
}

type simulation struct {
	Result struct {
		Result  bool   `json:"result"`
		Message string `json:"message"`
	} `json:"result"`
	ConstantResult []string `json:"constant_result"`
	EnergyUsed     int64    `json:"energy_used"`
	Transaction    struct {
		Ret []struct {
			Ret string `json:"ret"`
		} `json:"ret"`
	} `json:"transaction"`
}

type rentalPrice struct {
	OK           bool   `json:"ok"`
	PriceSun     string `json:"priceSun"`
	BilledEnergy int64  `json:"billedEnergy"`
	QuotedAt     string `json:"quotedAt"`
}

// Estimate returns the cost of one USDT transfer. It only reads.
func Estimate(ctx context.Context, options Options) (*Fee, error) {
	options = withDefaults(options)
	sender := options.From
	if sender == "" {
		sender = exampleSender
	}
	recipientWord, err := addressToWord(options.To)
	if err != nil {
		return nil, err
	}
	if _, err := addressToWord(sender); err != nil {
		return nil, err
	}
	amountWord, err := amountToWord(options.Amount)
	if err != nil {
		return nil, err
	}

	var transfer, balance simulation
	var resources struct{ EnergyLimit, EnergyUsed, NetLimit, NetUsed, FreeNetLimit, FreeNetUsed int64 }
	var parameters struct {
		ChainParameter []struct {
			Key   string `json:"key"`
			Value int64  `json:"value"`
		} `json:"chainParameter"`
	}
	wallet := func(method string, body map[string]any, target any) func() error {
		return func() error { return readJSON(ctx, options.Node+"/wallet/"+method, body, target) }
	}
	simulate := func(selector, parameter string, target *simulation) func() error {
		return wallet("triggerconstantcontract", map[string]any{
			"owner_address": sender, "contract_address": usdtContract,
			"function_selector": selector, "parameter": parameter, "visible": true,
		}, target)
	}
	calls := []func() error{
		simulate("transfer(address,uint256)", recipientWord+amountWord, &transfer),
		simulate("balanceOf(address)", recipientWord, &balance),
		wallet("getchainparameters", map[string]any{}, &parameters),
	}
	if options.From != "" {
		calls = append(calls, wallet("getaccountresource", map[string]any{"address": sender, "visible": true}, &resources))
	}
	if err := inParallel(calls); err != nil {
		return nil, err
	}

	failed := len(transfer.Transaction.Ret) > 0 && transfer.Transaction.Ret[0].Ret == "FAILED"
	if !transfer.Result.Result || transfer.Result.Message != "" || failed {
		reason := transfer.Result.Message
		if reason == "" {
			reason = "no reason given"
		}
		return nil, fmt.Errorf("the transfer would fail: %s. Does %s hold %s USDT?", reason, sender, options.Amount)
	}
	if len(balance.ConstantResult) == 0 {
		return nil, errors.New("the node did not return the balance of the recipient")
	}

	var energyFee, bandwidthFee int64
	for _, parameter := range parameters.ChainParameter {
		switch parameter.Key {
		case "getEnergyFee":
			energyFee = parameter.Value
		case "getTransactionFee":
			bandwidthFee = parameter.Value
		}
	}

	fee := &Fee{
		Recipient:          options.To,
		Amount:             options.Amount,
		RecipientHoldsUSDT: strings.Trim(balance.ConstantResult[0], "0") != "",
		EnergyNeeded:       transfer.EnergyUsed,
		EnergyMissing:      transfer.EnergyUsed,
		BandwidthSun:       transferBandwidth * bandwidthFee,
		FeeLimitSun:        max(30_000_000, (transfer.EnergyUsed*energyFee*11+9)/10),
	}
	if options.From != "" {
		available := max(0, resources.EnergyLimit-resources.EnergyUsed)
		fee.Sender = &options.From
		fee.EnergyAvailable = &available
		fee.EnergyMissing = max(0, fee.EnergyNeeded-available)
		if max(resources.FreeNetLimit-resources.FreeNetUsed, resources.NetLimit-resources.NetUsed) >= transferBandwidth {
			fee.BandwidthSun = 0
		}
	}
	fee.BurnSun = fee.EnergyMissing * energyFee

	if fee.EnergyMissing == 0 {
		fee.Advice = EnoughEnergy
		return fee, nil
	}
	fee.Advice = NoPrice
	var rental rentalPrice
	priceURL := fmt.Sprintf("%s?energy=%d", options.PriceAPI, max(fee.EnergyMissing, smallestRental))
	if err := readJSON(ctx, priceURL, nil, &rental); err != nil || !rental.OK {
		return fee, nil
	}
	rentSun, err := strconv.ParseInt(rental.PriceSun, 10, 64)
	if err != nil {
		return fee, nil
	}
	fee.RentSun, fee.RentBilledEnergy, fee.RentQuotedAt = &rentSun, &rental.BilledEnergy, &rental.QuotedAt
	fee.Advice = Rent
	if rentSun >= fee.BurnSun {
		fee.Advice = Burn
	}
	return fee, nil
}

func withDefaults(options Options) Options {
	if options.Amount == "" {
		options.Amount = "1"
	}
	if options.Node == "" {
		options.Node = DefaultNode
	}
	if options.PriceAPI == "" {
		options.PriceAPI = DefaultPriceAPI
	}
	return options
}

func inParallel(calls []func() error) error {
	results := make(chan error, len(calls))
	for _, call := range calls {
		go func() { results <- call() }()
	}
	var failures []error
	for range calls {
		failures = append(failures, <-results)
	}
	return errors.Join(failures...)
}

func addressToWord(address string) (string, error) {
	notAddress := fmt.Errorf("not a TRON address: %s", address)
	number := new(big.Int)
	for _, character := range address {
		digit := strings.IndexRune(alphabet, character)
		if digit < 0 {
			return "", notAddress
		}
		number.Add(number.Mul(number, big.NewInt(58)), big.NewInt(int64(digit)))
	}
	if number.BitLen() > 200 {
		return "", notAddress
	}
	raw := number.FillBytes(make([]byte, 25))
	first := sha256.Sum256(raw[:21])
	second := sha256.Sum256(first[:])
	if raw[0] != 0x41 || !bytes.Equal(raw[21:], second[:4]) {
		return "", notAddress
	}
	return strings.Repeat("0", 24) + hex.EncodeToString(raw[1:21]), nil
}

var amountPattern = regexp.MustCompile(`^([0-9]{1,15})(?:\.([0-9]{1,6}))?$`)

func amountToWord(amount string) (string, error) {
	match := amountPattern.FindStringSubmatch(amount)
	if match == nil {
		return "", fmt.Errorf("not a USDT amount: %s", amount)
	}
	units, _ := new(big.Int).SetString(match[1]+match[2]+strings.Repeat("0", 6-len(match[2])), 10)
	return fmt.Sprintf("%064x", units), nil
}

func readJSON(ctx context.Context, address string, body, target any) error {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	method, content := http.MethodGet, []byte(nil)
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		method, content = http.MethodPost, encoded
	}
	request, err := http.NewRequestWithContext(ctx, method, address, bytes.NewReader(content))
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		host, _ := url.Parse(address)
		return fmt.Errorf("%s answered %d", host.Host, response.StatusCode)
	}
	var raw json.RawMessage
	if err := json.NewDecoder(response.Body).Decode(&raw); err != nil {
		return err
	}
	var problem struct{ Error string }
	if json.Unmarshal(raw, &problem) == nil && problem.Error != "" {
		return errors.New(problem.Error)
	}
	return json.Unmarshal(raw, target)
}
